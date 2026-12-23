// The authoritative game server: one process, one port. Serves the built
// client from dist/, upgrades /ws to WebSocket, runs every live match's Sim
// on a fixed-step 20 Hz accumulator, and streams team-scoped snapshots.
// Every connection belongs to an account (ADR 0006) or to a Guest (ADR
// 0024): the upgrade itself is refused without one or the other, so
// nothing below this line has to wonder who it is talking to. No database still: accounts, sessions and the
// match log are JSON files under DATA_DIR.

import { randomBytes } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { pipeline } from 'node:stream';
import { type WebSocket, WebSocketServer } from 'ws';
import { COMMONS_ROUTE, type Place } from '../src/net/commons';
import { countTakedowns } from '../src/net/earned_skins';
import { missionsAt } from '../src/net/missions';
import {
  type Mode,
  SOLO_HOST_PROTOCOL,
  SOLO_INVITE_BUSY,
  SOLO_INVITE_PROTOCOL,
  SOLO_RESUME_GONE,
  SOLO_RESUME_PROTOCOL,
} from '../src/net/progress';
import {
  type ForgedMatchAssets,
  isFiniteVec,
  parseClientMsg,
  type ServerMsg,
  stepOnWire,
} from '../src/net/protocol';
import { REPLAY_VERSION } from '../src/net/replay';
import { RANKED_GOAL, seasonAt } from '../src/net/season';
import { snowsOn } from '../src/net/snow_days';
import { CHAMPIONS } from '../src/sim/content/champions';
import { contentFingerprint } from '../src/sim/content/fingerprint';
import type { ForgedChampionDef } from '../src/sim/forge/forged_def';
import { validateForged } from '../src/sim/forge/validate';
import { PlayLedger } from '../src/sim/playbook/report';
import { validatePlaybook } from '../src/sim/playbook/validate';
import { TWO_TEAMS } from '../src/sim/teams';
import { DT } from '../src/sim/types';
import { foldName, nameErrorMessage } from './account_name';
import {
  type Account,
  AccountRegistry,
  publicAccount,
  type RecruitError,
  type RegisterError,
  selfAccount,
} from './accounts';
import { CONFIRM_TTL_MS, RESET_TTL_MS, TokenStore } from './action_tokens';
import { AFK_SWEEP_TICKS, AFK_WARN_SECONDS } from './afk';
import { API_RATE_PER_MIN, ApiLimiter } from './api_limit';
import { ARENA_PLAY_NOW_PER_DAY, ARENA_ROUND_MS } from './arena';
import { ArenaRunner } from './arena_runner';
import { type ArenaDeps, challenge, playNow, roundDue, runArenaRound } from './arena_service';
import { chooseArt, deleteArtFor, generateArt, iconsOf, listArt, splashOf } from './art';
import { appendExchange, botChat, clearBotChat, windowTurns } from './bot_chats';
import { fillWithBots, TEAM_SIZE } from './bot_fill';
import { type BotPageDeps, describeBotPage } from './bot_page';
import { botSeatsOf } from './bot_record_seats';
import {
  addEntry,
  getEntry,
  listEntries,
  parseUpload,
  RECORD_UPLOAD_MAX,
  rowOf,
} from './bot_records';
import { BotStore } from './bot_store';
import { botWayStats } from './bot_way_stats';
import {
  type BotDeps,
  createBot,
  deleteBot,
  getVersion,
  listBots,
  listVersions,
  ownedBot,
  PLAYBOOK_JSON_MAX,
  revertBot,
  saveBot,
  setAutoApply,
  setDeposited,
  setOpenPlaybook,
} from './bots';
import { buildId, buildInfo, deployStamp, readBuildId } from './build_info';
import { withBuildTag } from './build_tag';
import { dropFromClassic } from './classic_drop';
import { rejoinClassic, rejoinNotice } from './classic_rejoin';
import {
  classicDoorRefused,
  classicPlaying,
  classicSeatHeld,
  leaveClassicDoors,
} from './classic_seat';
import { budgetKey, CodeGuard, NAME_LIMIT_MESSAGE } from './code_guess';
import { CommonsError, CommonsService } from './commons';
import { ConnectionLimiter } from './conn_limit';
import { clearCookie, crossSiteRequest, parseCookies, serializeCookie } from './cookies';
import { authorizeUrl, CALLBACK_PATH, DiscordOauth, discordConfigFromEnv } from './discord_oauth';
import { DiscordFlows } from './discord_state';
import { logDiskUse } from './disk_use';
import { displayOf, forgedMatchAssets, modelPointers, setForgedDisplay } from './display';
import { chooseDropIn, type DropInCandidate, presenceOf } from './drop_in';
import { clientAddress, edgeConfig, originAllowed } from './edge';
import { emailErrorMessage } from './email_address';
import { CLAIM_TTL_MS } from './email_claim';
import { EMBER_PRICES, EMBERS_PER_WEEK, IMAGE_PRICE_RESOLD } from './embers';
import { sendEventReminder } from './event_reminder';
import { FeedbackStore, parseFeedback } from './feedback';
import {
  animateChampion,
  buildModel,
  DRAFT_JSON_MAX,
  deleteDraft,
  finalizeStatus,
  forgeWeapon,
  listDrafts,
  refreshWeeklyGrant,
  saveDraft,
} from './forge';
import { briefChampion } from './forge_brief';
import { CHAT_JSON_MAX, chatsOf, saveChat } from './forge_chats';
import { ForgeStore } from './forge_store';
import { changeContacts, FriendService, recentTeam } from './friends';
import { canPlayForged, listGallery, reportForged, setVisibility, toggleLike } from './gallery';
import { catalogRoles } from './generation/house_clips';
import { MockProvider } from './generation/mock';
import { DEFAULT_IMAGE_MODEL, OpenAIImages } from './generation/openai_images';
import { downloadToFile, type PipelineDeps, recoverStaleJobs } from './generation/pipeline';
import { placeholderFor } from './generation/placeholder';
import { type GenerationProvider, WEAPON_FAMILIES } from './generation/provider';
import { SplitProvider } from './generation/split';
import { TripoProvider } from './generation/tripo';
import {
  GUEST_COOKIE,
  GUEST_COOKIE_MAX_AGE_S,
  type Guest,
  GuestStore,
  gentleTeams,
  guestClaim,
  guestNameMessage,
  guestRefused,
  isGuestId,
  ratedWithGuests,
} from './guests';
import { buildHomePage } from './home_page';
import { buildBotLadder, buildLadder } from './ladder';
import { type BotSummary, buildLadderPage, type LadderSeed, placeOf } from './ladder_page';
import {
  buildLandingPage,
  guardedLookup,
  type LandingOwnInput,
  landingInvite,
} from './landing_page';
import {
  backfillLaurels,
  CHAMPION_PRICES,
  playableAt,
  rotationAt,
  STARTER_COLLECTION,
} from './laurels';
import { isLobbyDoor, lobbyDoor, lobbyOfUnits, seatTags } from './lobby_doors';
import { accountKey, addressKey, LoginThrottle } from './login_throttle';
import { confirmMail, confirmUrl, publicOrigin, resetMail, resetUrl } from './mail_messages';
import { mailerFromEnv } from './mailer';
import { Match, type MatchPick } from './match';
import { closeMatch } from './match_close';
import { type OwnedSeat, type RatingBook, rateMatch } from './match_rating';
import { Matchmaker, type MatchSource } from './matchmaker';
import {
  answerProposal,
  buildBriefing,
  type NightCoachDeps,
  nightDue,
  runNight,
} from './night_coach';
import { COACH_IDLE_DAYS } from './night_eligibility';
import { passwordErrorMessage, validatePassword } from './password';
import { planet } from './planet';
import { type CoachDeps, coachPlaybook } from './playbook_suggest';
import { bankAwards, humanSeats, MatchPoints } from './points';
import {
  buildPointsLadder,
  type PointsEntry,
  type PointsReader,
  placedLines,
} from './points_ladder';
import { PracticeReportStore, parsePracticeReport } from './practice_reports';
import { buildProfile } from './profile';
import { complete, earnSoloCrest, type Finish, history, unlock } from './progress';
import { CEILING_DEFAULTS, checkQuota, DAY_MS, spendQuota } from './quotas';
import { rankedPool } from './ranked_pool';
import { BASE_RATING, LEAVER_LOCKOUT_MS } from './rating';
import { talliesOf } from './record_tally';
import { buildMatchRecord, type MatchRecord } from './records';
import { checkReference, refusalMessage } from './reference_check';
import { setForgedAttackRange } from './reforge';
import { RejoinRegistry } from './rejoin';
import { failureReply } from './route_failure';
import { royaleFactory as royaleSimFactory } from './royale_build';
import { isRoyaleNewcomer, RoyaleVeterans } from './royale_join';
import { RoyaleService } from './royale_service';
import type { RoyaleSimFactory } from './royale_sim';
import { sealChampion, unsealChampion } from './seal';
import { seasonTotals, standings } from './season';
import { type ChangedSeat, matchSeatSends, type SeatChange } from './seat_change';
import {
  browserOf,
  buildSeatReport,
  clearSeatSamples,
  countryOf,
  doorOnWire,
  echoSample,
  isMobileAgent,
  type SeatBrowser,
  type SeatEnd,
  type SeatQueue,
  type SeatSystem,
  type SeenQuality,
  seeQuality,
  systemOf,
} from './seat_report';
import { leaveAbsentToBots } from './select_absent';
import { COOKIE_NAME, SESSION_TTL_MS, SessionStore } from './sessions';
import { SkinCount } from './skin_count';
import { refuseEarned, skinDoor } from './skin_door';
import { CATCH_UP_PROBE_MS, pacedEvents, SnapPace } from './snap_pace';
import { round2 } from './snapshot';
import { CommunityService, chatLine, SocialError } from './social';
import { MessageBudget, ProbeClock } from './socket_budget';
import { BOOT_OPEN_RETRY, openWithRetry } from './sqlite_open';
import { starOrchard } from './star_orchard';
import { planStatic, readFileStamps, type StaticRequest, statStaticFile } from './static_files';
import { isWebsiteId, STATS_SCRIPT, withStatsTag } from './stats_tag';
import {
  appendJsonl,
  maxNumberedJson,
  pruneNumberedJson,
  readJsonl,
  saveJsonAtomic,
  sweepTornJson,
} from './store';
import { suggestKit } from './suggest';
import { suggestLook } from './suggest_look';
import { suggestStats } from './suggest_stats';
import { thornfrayGames } from './thornfray_pool';
import { ThornfrayService } from './thornfray_service';
import { formatTickReport, TickMeter } from './tick_meter';
import {
  nextVisit,
  VISIT_COOKIE,
  VISIT_MAX_AGE_S,
  visitChoice,
  visitIdOf,
  withVisitTag,
} from './visit_cookie';
import { walkOutPenalty } from './walk_out';
import { type WayStats, wayStatsOf } from './way_stats';
import { playedByHand, seatWay, type Way } from './ways';
import { STREAM_DEFLATE, streamLine } from './ws_deflate';

const PORT = Number(process.env.PORT ?? 8787);
const DIST = path.resolve(process.cwd(), 'dist');
// The bundle this process serves, for the clients to compare against
// their own (server/build_info.ts); null in development, where Vite
// serves the page.
// The bundle this server serves and the stamp of this deployment, as one
// id the page carries and /api/public/build repeats (server/build_tag.ts).
const BUILD_ID = buildId(readBuildId(DIST), deployStamp());
// The content stamp of every file under public/, as the build wrote them
// beside the client (scripts/public_stamps.ts): the addresses a page
// stamps with them are kept for good across deployments, for as long as
// the file stays the same (server/static_files.ts).
const FILE_STAMPS = readFileStamps(DIST);
// Runtime state on disk: account identities and the match log. DATA_DIR is
// the volume to mount in production; nothing else persists.
const DATA_DIR = process.env.DATA_DIR ?? path.resolve(process.cwd(), 'data');
const TICK_MS = DT * 1000;
const MATCH_LINGER_MS = 20_000;
// How long a match with zero connected players keeps running so a dropped
// player (or a reloading solo player) can claim their seat back.
const REJOIN_GRACE_MS = 60_000;
const MAX_MSG_BYTES = 4096;
// Abuse bound on live sims per process. Sockets per address are capped by
// server/conn_limit.ts.
const MAX_MATCHES = 50;
// What to believe about a connection that came through a proxy: how deep
// the forwarded chain is (TRUST_PROXY) and which pages may open a socket
// besides our own (ALLOWED_ORIGINS). Both default to trusting nothing.
const EDGE = edgeConfig(process.env);

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.map': 'application/json',
  '.json': 'application/json',
  '.png': 'image/png',
  '.webp': 'image/webp',
  // The landing art is the one jpg in the tree, and the first thing a
  // visitor loads. Without this it went out as application/octet-stream,
  // which browsers sniff past for an <img> but which makes the preload
  // link in ui/home_backdrop.ts a coin flip.
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  // The display face, self-hosted (PRIVACY.md). A font sent as
  // application/octet-stream is refused outright by a browser that trusts
  // nosniff, and the page silently falls back to Georgia.
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.glb': 'model/gltf-binary',
  '.wasm': 'application/wasm',
  // The recorded sound bank (public/sfx/).
  '.ogg': 'audio/ogg',
  '.mp4': 'video/mp4',
};

interface Client {
  id: number;
  ws: WebSocket;
  // Both settled on the upgrade, from the session cookie: there is no
  // anonymous window in which a client exists without an account. A
  // Guest's id is negative (server/guests.ts) and no account lookup made
  // with it finds anything.
  accountId: number;
  name: string;
  // A Guest (ADR 0024): the public queue, the private lobby (ADR 0036)
  // and the match it lands in; spectating and the Forge queue need an
  // account.
  guest: boolean;
  // For the seat report (server/seat_report.ts, PRIVACY.md): the country
  // Cloudflare names for the connection, whether the browser says it is a
  // phone and which family of browser and of system it says it is, and the
  // last round trips measured with WebSocket pings.
  country: string | null;
  mobile: boolean;
  browser: SeatBrowser;
  system: SeatSystem;
  pings: number[];
  // The longest the page stood still before each of those echoes, as it
  // said (server/seat_report.ts gapOnWire), GAP_UNKNOWN where it did not.
  gaps: number[];
  // The frames a second the page said it drew with each probe's echo, and
  // how finely over the whole socket.
  fps: number[];
  quality: SeenQuality | null;
  // How often the socket takes its match's snapshots (server/snap_pace.ts):
  // a fifth of them while it falls behind.
  pace: SnapPace;
  // The JSON text handed to the socket so far, for its line at the close
  // (server/ws_deflate.ts).
  textBytes: number;
  // The session this socket came in on, so closing it can be traced back
  // to a logout elsewhere.
  sessionId: string;
  // The connection's key for the private lobby's budgets
  // (server/code_guess.ts budgetKey): in memory only, never logged.
  budgetKey: string;
  matchId: number | null;
}

const clients = new Map<number, Client>();
interface MatchEntry {
  match: Match;
  endedAt: number | null;
  failures: number;
  // Set when the last connected player drops; the match survives a grace
  // window for rejoins instead of being reaped on the spot.
  abandonedAt: number | null;
  // Only public-queue matches can be rated; a private lobby never is
  // (it would be a boosting machine otherwise).
  ratedEligible: boolean;
  // Bot seats by unit id (ADR 0013): the owning account and the seat name,
  // kept here because a coach may close the tab and still be rated; the
  // bot and its version, for the Record written at the end.
  botSeats: Map<number, { accountId: number; name: string; botId?: string; version?: number }>;
  // A public classic-queue match, the only kind a newcomer drops into
  // (ADR 0025).
  publicQueue: boolean;
  challenge: boolean;
  // Who took a bot's seat after the start (ADR 0025): never rated for it,
  // never recorded under it, never a leaver.
  dropIns: Set<number>;
  // What the seats still owe the earned skins' takedown count.
  skins: SkinCount;
  // Which queue it came from, and the clients whose seat already wrote its
  // report (server/seat_report.ts): one line per seat, whichever way it ends.
  queue: SeatQueue;
  reported: Set<number>;
  // Time and deaths per play for the bot seats' Records (src/sim/playbook/report.ts).
  ledger: PlayLedger;
  // A Forge-queue match: its deltas land on the Forge queue's own rating
  // (ADR 0011), never the classic ladder.
  forge: boolean;
  // What the human seats earn on the ladder of points (ADR 0027): a
  // classic public queue match only, never a lobby or the Forge queue. It
  // holds the teams the match's start seated the Gentle player on, which
  // weigh the points of the seats facing them.
  points: MatchPoints | null;
  // The private lobby each seat came from, by unit (ADR 0036), for the
  // seat's match_start at the start and on a rejoin.
  lobbyOfUnit: Map<number, string>;
}
const matches = new Map<number, MatchEntry>();

// A tab entering a royale or a Thornfray: it and every other tab of its
// account leave the 5v5's queue and lobbies (server/classic_seat.ts).
function leaveClassicQueues(id: number): void {
  const entering = clients.get(id);
  if (!entering) {
    for (const mm of matchmakers) mm.removeEverywhere(id);
    return;
  }
  leaveClassicDoors(
    entering,
    clients.values(),
    (clientId) => {
      let left = false;
      for (const mm of matchmakers) left = mm.removeEverywhere(clientId) || left;
      return left;
    },
    (clientId) =>
      send(clientId, {
        t: 'error',
        message: 'You joined another match from another tab.',
      }),
  );
}
// Whether an account plays a seat in a running 5v5 from any of its tabs
// (server/classic_seat.ts): the battle royale and Thornfray ask it.
function playsClassic(owner: number): boolean {
  return classicPlaying(owner, clients.values(), (matchId, clientId) => {
    const entry = matches.get(matchId);
    return entry !== undefined && entry.endedAt === null && entry.match.players.has(clientId);
  });
}
// Abandoned seats and leaver lockouts, both keyed on the account
// (server/rejoin.ts): the seat comes back on whatever device its owner
// logs in from, and the lockout follows the person who earned it.
const rejoins = new RejoinRegistry();

function holdsClassic(owner: number): boolean {
  return classicSeatHeld(rejoins.held(owner), (matchId) => matches.get(matchId)?.endedAt === null);
}
let nextClientId = 1;
let nextMatchId = 1;

const registry = new AccountRegistry(path.join(DATA_DIR, 'accounts.json'));
// What practice matches send at their end (server/practice_reports.ts):
// one line each, read by scripts/practice.mjs and nothing else.
const practiceReports = new PracticeReportStore(path.join(DATA_DIR, 'practice.jsonl'));
// What players write in the feedback box (server/feedback.ts): one line
// each, read with scripts/feedback.mjs and by nothing else.
const feedback = new FeedbackStore(path.join(DATA_DIR, 'feedback.jsonl'));
const sessions = new SessionStore(path.join(DATA_DIR, 'sessions.json'));
// Guests (ADR 0024): in memory until one scores or names itself, kept on
// disk from then on under a hashed token (ADR 0027).
const guests = new GuestStore({ file: path.join(DATA_DIR, 'guests.json') });
// A name a Guest chose is nobody else's, accounts included (ADR 0027).
registry.holdNamesElsewhere((fold) => guests.holderOf(fold) !== undefined);
// What a wrong password costs the next attempt (server/login_throttle.ts).
const logins = new LoginThrottle();
// One-time links for confirming an address and for resetting a password
// (ADR 0007). Persisted, because a deploy replaces the container and every
// pending link in somebody's inbox would die with it.
const tokens = new TokenStore(path.join(DATA_DIR, 'tokens.json'));
// Asking for a reset makes this server send mail to a third party, so it
// is rate limited per address on its own budget. "Attempt" here means
// "request", not "wrong guess": the cost is the mail, not the mistake.
const resets = new LoginThrottle();
// A third party this process talks to, and only outbound. Without
// MAIL_API_KEY it logs links instead of sending them, and says so at boot.
const mailer = mailerFromEnv(process.env);
// What the links in those mails point at.
const ORIGIN = publicOrigin(process.env, EDGE.origins, PORT);
// The other one, and it is entirely optional (ADR 0009): without the two
// Discord secrets the routes below answer "not configured", the client
// never offers the button, and everything else works exactly as before.
const DISCORD = discordConfigFromEnv(process.env, ORIGIN);
const discord = DISCORD ? new DiscordOauth(DISCORD) : null;
// The anti-forgery states in flight. In memory only: a state is minutes
// old and its owner is watching.
const discordFlows = new DiscordFlows();
// The Forge's own store (ADR 0011): SQLite for forged champions, the
// creation ledger, and generation jobs; accounts stay in their JSON
// registry and rows here reference their ids.
const forgeStore = openWithRetry(
  'forge.sqlite3',
  () => new ForgeStore(path.join(DATA_DIR, 'forge.sqlite3')),
  BOOT_OPEN_RETRY,
);
// Bots on the account (ADR 0013): their own SQLite beside the Forge's, so
// the two land in parallel without sharing a file or a module.
const botStore = openWithRetry(
  'bots.sqlite3',
  () => new BotStore(path.join(DATA_DIR, 'bots.sqlite3')),
  BOOT_OPEN_RETRY,
);
// The audience counter's site (PRIVACY.md, docs/deploy.md): the id Umami
// gave this deployment, and the one value from the environment that
// reaches the page. Empty, or not an id, and the page goes out without
// the tag; the boot line says which.
const STATS_WEBSITE_ID = (process.env.STATS_WEBSITE_ID ?? '').trim();
const STATS_ON = isWebsiteId(STATS_WEBSITE_ID);
// Where every generated file lives (splash candidates, model sheets,
// models), served back to logged-in clients by the asset route below.
const ASSETS_DIR = path.join(DATA_DIR, 'assets');
// The generation provider (ADR 0010): Tripo with a key, the mock when
// asked for keyless dev, otherwise absent and finalize says so.
function generationFromEnv(): PipelineDeps | null {
  let provider: GenerationProvider | null = null;
  // What one image costs here. It follows the provider that ends up
  // making it, because the same act has two prices now (server/embers.ts).
  let imagePrice = IMAGE_PRICE_RESOLD;
  if (process.env.TRIPO_API_KEY) {
    const tripo = new TripoProvider(process.env.TRIPO_API_KEY, {
      ...(process.env.TRIPO_IMAGE_MODEL ? { imageModel: process.env.TRIPO_IMAGE_MODEL } : {}),
    });
    provider = tripo;
    // The 2D bought where it is made: OpenAI sells the model Tripo
    // resells, at less than half (server/generation/openai_images.ts).
    // The 3D stays with Tripo, which is the only one that makes any.
    if (process.env.OPENAI_API_KEY) {
      const art = new OpenAIImages(process.env.OPENAI_API_KEY, {
        ...(process.env.OPENAI_IMAGE_MODEL ? { model: process.env.OPENAI_IMAGE_MODEL } : {}),
        ...(process.env.OPENAI_IMAGE_SIZE ? { size: process.env.OPENAI_IMAGE_SIZE } : {}),
        ...(process.env.OPENAI_IMAGE_QUALITY ? { quality: process.env.OPENAI_IMAGE_QUALITY } : {}),
      });
      provider = new SplitProvider(art, tripo, { stageDir: path.join(DATA_DIR, 'staged') });
      imagePrice = EMBER_PRICES.image;
      console.log(
        `generation: 2D on OpenAI (${process.env.OPENAI_IMAGE_MODEL || DEFAULT_IMAGE_MODEL}), ` +
          `3D on Tripo; an image costs ${imagePrice} embers instead of ${IMAGE_PRICE_RESOLD}`,
      );
    }
    // Fire and forget: the balance names the key live (or not) at boot
    // without holding the server's start on a third party.
    void tripo.balance().then((credits) => {
      console.log(
        `generation: tripo (TRIPO_API_KEY set), real generations from here on; ` +
          `credit balance ${credits < 0 ? 'unavailable' : credits}`,
      );
    });
  } else if (process.env.GENERATION_PROVIDER === 'mock') {
    console.log('generation: mock provider (GENERATION_PROVIDER=mock), placeholder assets');
    provider = new MockProvider();
    imagePrice = EMBER_PRICES.image;
  }
  if (!provider) return null;
  return {
    storage: forgeStore,
    provider,
    imagePrice,
    assetsDir: ASSETS_DIR,
    // The house clip library ships inside the served client build.
    publicDir: DIST,
    // Per-champion asset budgets (ADR 0010), server-configurable like
    // every other number in the plan; zero disables one.
    budgets: {
      imageKb: envNumber('ASSET_MAX_IMAGE_KB', 4096),
      // A real five-clip baked GLB measured 58 MB live (2026-08-31): the
      // ceiling bounds abuse, not the normal case, until compression
      // tuning lands.
      modelKb: envNumber('ASSET_MAX_MODEL_KB', 81920),
    },
    download:
      provider.id === 'mock'
        ? (url, dest) => {
            // Mock URLs are not fetchable; a real placeholder (a valid PNG
            // or animated GLB, picked by extension) stands in so every
            // surface downstream renders something honest in keyless dev.
            mkdirSync(path.dirname(dest), { recursive: true });
            writeFileSync(dest, placeholderFor(url, dest));
            return Promise.resolve();
          }
        : downloadToFile,
  };
}
const generation = generationFromEnv();
{
  // A crash mid-generation is swept on boot: the job fails, the creation
  // refunds.
  const swept = recoverStaleJobs(forgeStore);
  if (swept > 0) console.log(`generation: refunded ${swept} job(s) killed by the last shutdown`);
}
// Every plan number is server-configurable (plan-forge phase 8); an unset
// or unparseable variable falls back, so a compose pass-through of an
// empty string never silently becomes zero.
function envNumber(name: string, fallback: number): number {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}
const botDeps: BotDeps = {
  store: botStore,
  botCap: envNumber('BOT_CAP', 100),
  depositCap: envNumber('BOT_DEPOSIT_CAP', 3),
  // The collection alone, without the week's rotation: a bot outlives the
  // week it was made in, and one written on a rotating champion would
  // stop being fieldable on the Monday (ADR 0018).
  collectionOf: (accountId) => registry.collection(accountId),
  wearable: (owner, championId, skin) => wearable(owner, championId, skin),
};
// The Bot page (server/bot_page.ts): the store and the owner's name.
const botPageDeps: BotPageDeps = {
  store: botStore,
  ownerName: (accountId) => registry.findById(accountId)?.name ?? null,
};
// The coach behind the Academy: the same key as the kit conversation,
// one model, depth as effort.
const coachDeps: CoachDeps = {
  store: botStore,
  apiKey: process.env.ANTHROPIC_API_KEY?.trim() || null,
  ...(process.env.BOT_COACH_MODEL?.trim() ? { model: process.env.BOT_COACH_MODEL.trim() } : {}),
  // The calibration log and the ledger both live in the Forge store, for
  // every paid act in the game and not only the Forge's own (ADR 0017).
  spend: (sample) => forgeStore.addSpendSample(sample),
  charge: (accountId, embers, ref) =>
    forgeStore.addCreditEntry({
      accountId,
      delta: -embers,
      reason: 'spend',
      ref,
      at: Date.now(),
    }),
  balance: (accountId) => forgeStore.creditBalance(accountId),
};
const forgeDeps = {
  store: forgeStore,
  generation,
  emberGrant: envNumber('EMBERS_PER_WEEK', EMBERS_PER_WEEK),
  draftCap: envNumber('FORGE_DRAFT_CAP', 50),
};
// The gallery (plan-forge phase 7) shares the store; the takedown
// threshold is server-configurable like the creation grant.
const galleryDeps = {
  store: forgeStore,
  reportThreshold: envNumber('REPORT_TAKEDOWN_THRESHOLD', 3),
};
// The server's daily ceilings (ADR 0017). What one account may spend is
// its ember balance; these bound what every account together may ask for
// in a rolling day, which no per-account number can. Zero disables one.
const quotaDeps = {
  store: forgeStore,
  ceilings: {
    generation: envNumber('SERVER_GENERATIONS_PER_DAY', CEILING_DEFAULTS.generation),
    animate: envNumber('SERVER_ANIMATIONS_PER_DAY', CEILING_DEFAULTS.animate),
    gen2d: envNumber('SERVER_2D_PER_DAY', CEILING_DEFAULTS.gen2d),
    agent: envNumber('SERVER_AGENT_PER_DAY', CEILING_DEFAULTS.agent),
  },
};
// Kit suggestions from the splash art (the agent surface): behind an
// Anthropic key, answering honestly when unconfigured, on the 'agent'
// meter that has waited for it.
const suggestDeps = {
  store: forgeStore,
  apiKey: process.env.ANTHROPIC_API_KEY?.trim() || null,
  assetsDir: ASSETS_DIR,
  ...(process.env.SUGGEST_MODEL?.trim() ? { model: process.env.SUGGEST_MODEL.trim() } : {}),
};
console.log(
  suggestDeps.apiKey
    ? 'suggestions: on (ANTHROPIC_API_KEY set), the kit, stat and look conversations are live'
    : 'suggestions: off (no ANTHROPIC_API_KEY set)',
);
// The reference check rides the same key: one small look at the chosen
// reference at the build's classify stage, where stopping is still free
// (server/reference_check.ts). Without a key there is no check and
// builds run exactly as they did.
if (generation && suggestDeps.apiKey) {
  generation.checkReference = (image) =>
    checkReference(suggestDeps, image).then((v) =>
      v === null || v.usable ? null : refusalMessage(v),
    );
  console.log('generation: the model reference is read before a build spends on it');
}
// The 2D art surface (plan-forge phase 4): splash and icon candidates on
// the gen2d meter, sharing the pipeline's provider and assets dir.
const artDeps = {
  store: forgeStore,
  generation,
  quota: quotaDeps,
  historyCap: envNumber('ART_HISTORY_CAP', 12),
};
// The blanket per-address rate limit over /api (phase 8); the login
// throttle keeps its own sharper backoff. Zero disables it.
const apiLimiter = new ApiLimiter(envNumber('API_RATE_PER_MIN', API_RATE_PER_MIN));
// The Commons is read every few seconds by each page that shows it
// (server/commons.ts), so its reads have a budget of their own: several
// people behind one address never spend what their other requests need.
const commonsReads = new ApiLimiter(3 * envNumber('API_RATE_PER_MIN', API_RATE_PER_MIN));

const MATCHES_FILE = path.join(DATA_DIR, 'matches.jsonl');
// One line per seat a person held online (server/seat_report.ts): read with
// scripts/seat_report.mjs and by nothing else.
const SEATS_FILE = path.join(DATA_DIR, 'seats.jsonl');
// The round trip's measure: a WebSocket ping this often, the last ones kept.
const PING_EVERY_MS = 5000;
const PINGS_KEPT = 24;
const REPLAYS_DIR = path.join(DATA_DIR, 'replays');
// How many finished-match replays stay on disk (named by match id).
const REPLAY_KEEP = 40;
// The whole log stays in memory for profile queries; one line per match,
// appended as each ends (kilobytes each, guests-scale).
const matchLog: MatchRecord[] = readJsonl<MatchRecord>(MATCHES_FILE);

// A season counts earlier rated wins from the same quarter, including before an upgrade.
function grantCrown(owner: number, now: number): void {
  const account = registry.findById(owner);
  if (!account || account.progress?.missions?.frames.includes('crown')) return;
  const progress = account.progress ?? history(matchLog, owner);
  progress.missions ??= missionsAt(undefined, now);
  unlock(progress.missions, 'crown');
  registry.setProgress(owner, progress);
}

let quarter = seasonAt(Date.now());
const rankedTotals = seasonTotals(matchLog, Date.now());
for (const row of rankedTotals.values())
  if (row.wins >= RANKED_GOAL) grantCrown(row.id, Date.now());

function noteRatedMatch(rec: MatchRecord): void {
  if (!rec.rated || rec.queue) return;
  if (rec.at >= quarter.ends) {
    quarter = seasonAt(rec.at);
    rankedTotals.clear();
  }
  for (const row of seasonTotals([rec], rec.at).values()) {
    const current = rankedTotals.get(row.id);
    row.games += current?.games ?? 0;
    row.wins += current?.wins ?? 0;
    rankedTotals.set(row.id, row);
    if (row.wins >= RANKED_GOAL) grantCrown(row.id, rec.at);
  }
}

// One finished match pays its hand seats (ADR 0018). Called on every
// recorded match, Arena included, because the way is what decides: an
// Arena round or a seat the owner's bot played answers false here, so a
// playbook running overnight earns its owner nothing.
function payLaurels(rec: MatchRecord): void {
  for (const seat of rec.players) {
    if (seat.accountId === null) continue;
    if (!playedByHand(seatWay(rec, seat))) continue;
    registry.award(seat.accountId, seat.team === rec.winner, rec.at, rec.rated);
  }
}

// A refusal names which of the three it is and what to do about it: a
// shop that just says no teaches nothing (ADR 0017's rule about walls
// that never state their number).
const RECRUIT_REFUSALS: Readonly<Record<RecruitError, string>> = {
  unknown_account: 'This needs an account.',
  not_for_sale: 'That champion is not for sale.',
  already_owned: 'That champion is already in your collection.',
  not_enough_laurels: 'Not enough laurels for that champion yet.',
};

// The crossing into the laurel economy, once per account and never again
// (ADR 0018): what its recorded matches would have earned. Absent laurels
// is what marks an account as uncounted, so this is idempotent and runs
// on every boot for the sake of accounts made while it was already past.
function seedStandingAccounts(): void {
  let seeded = 0;
  for (const a of registry.all()) {
    const { laurels, lastWinDay } = backfillLaurels(matchLog, a.id);
    if (registry.seedLaurels(a.id, laurels, lastWinDay)) seeded++;
  }
  if (seeded > 0) console.log(`laurels: ${seeded} account(s) credited from the match log`);
}
seedStandingAccounts();
// A torn save's tmp is never read and never pruned; a replay's is as big as
// the replay. Saves are synchronous, so none is in flight here.
for (const dir of [DATA_DIR, REPLAYS_DIR]) {
  const swept = sweepTornJson(dir);
  if (swept.length > 0) console.log(`store: swept ${swept.length} torn tmp file(s) in ${dir}`);
}
// What the data directory holds by part and what its volume has left
// (server/disk_use.ts): at boot, and daily below.
logDiskUse(DATA_DIR);
// Match ids restart above everything already on disk: a replay file, a
// replay a Record entry still holds, a match log line. Ids name replay
// files, so an id handed out twice would overwrite a replay an older
// entry still points at, and its Match sheet would open somebody else's
// match.
nextMatchId = maxNumberedJson(REPLAYS_DIR) + 1;
for (const id of botStore.heldReplayIds()) if (id >= nextMatchId) nextMatchId = id + 1;
for (const m of matchLog)
  if (m.replayId !== undefined && m.replayId >= nextMatchId) nextMatchId = m.replayId + 1;
// The Arena (docs/design/bots.md): matches off the live loop in a worker
// thread bundled beside the server, inline when the bundle is missing
// (a dev host running the TypeScript straight). Match ids are shared with
// live matches so replay ids never collide.
const ARENA_WORKER = path.join(__dirname, 'arena_worker.cjs');
const arenaRunner = new ArenaRunner(existsSync(ARENA_WORKER) ? ARENA_WORKER : null);
const arenaDeps: ArenaDeps = {
  store: botStore,
  runner: arenaRunner,
  nameOf: (aid) => registry.findById(aid)?.name ?? null,
  nextMatchId: () => nextMatchId++,
  saveReplay: (id, record) => {
    saveJsonAtomic(path.join(REPLAYS_DIR, `${id}.json`), record);
    pruneNumberedJson(REPLAYS_DIR, REPLAY_KEEP, heldReplayIds());
  },
  // The append last: a full disk throws there, after the match is counted
  // and paid (the Arena's runner logs it and plays on).
  recordMatch: (rec) => {
    matchLog.push(rec);
    payLaurels(rec);
    appendJsonl(MATCHES_FILE, rec);
  },
  roundMs: envNumber('ARENA_ROUND_MINUTES', 60) * 60_000,
  playNowPerDay: envNumber('ARENA_PLAY_NOW_PER_DAY', ARENA_PLAY_NOW_PER_DAY),
  log: (line) => console.log(line),
};
// The night coach (docs/design/bots.md): the same coach as the Academy,
// asked once per bot per night about its Arena report; sparring on the
// Arena's runner decides whether the proposal stands.
const nightCoachDeps: NightCoachDeps = {
  store: botStore,
  runner: arenaRunner,
  coach: coachDeps.apiKey
    ? (accountId, botId, message) =>
        // Marked as the night's own spend: nobody is watching this one,
        // which is exactly what makes it worth telling apart.
        coachPlaybook({ ...coachDeps, spendDetail: 'night' }, accountId, {
          id: botId,
          messages: [{ role: 'user', text: message }],
          depth: 'quick',
        })
    : null,
  records: () => matchLog,
  // The night's model call is the only paid step; it is spent on bots
  // whose owner is still around (server/night_eligibility.ts).
  ownerSeenAt: (accountId) => registry.findById(accountId)?.seenAt ?? null,
  idleDays: envNumber('COACH_IDLE_DAYS', COACH_IDLE_DAYS),
  sparringPerSide: envNumber('SPARRING_PER_SIDE', 3),
  log: (line) => console.log(line),
};

// What a refused registration says, one line per way it can be refused.
// A table rather than a chain of ternaries, so a new way to be refused is
// one line and cannot be dropped by accident.
const REGISTER_ERRORS: Record<RegisterError, string> = {
  name_invalid: nameErrorMessage('charset'),
  name_blocked: 'That name is not allowed. Pick another one.',
  name_taken: 'That name is taken.',
  password_invalid: passwordErrorMessage('too_short'),
  email_invalid: emailErrorMessage('shape'),
  email_taken: 'An account already uses that email address.',
};

// The public shape of an account: publicAccount() drops the credential by
// construction rather than by deletion, and tests/architecture.test.ts
// holds that line for every route that ever serialises one.
// The account's ranked bots, for the ladder's detail and the bot ladders'
// rows: a page and a challenge each (CONTEXT.md: Bot page, Challenge).
function rankedBotsOf(accountId: number): BotSummary[] {
  return botStore
    .listByAccount(accountId)
    .filter((b) => b.deposited)
    .map((b) => ({
      id: b.id,
      name: b.name,
      championId: b.championId,
      tally: botStore.ratedTally(b.id),
    }));
}

function describeAccount(a: Account): unknown {
  return {
    ...publicAccount(a),
    profile: buildProfile(matchLog, a.id),
    bots: rankedBotsOf(a.id),
  };
}

// The ratings of one way (CONTEXT.md: Way), wherever that way keeps them:
// the registry by hand, the bot store live and in the Arena, the Forge
// store for its queue. What the ladder page and the account's place rank.
// The seeds of one ladder, one per rated subject (ADR 0016): accounts on
// the hand and Forge ways, bots on the two bot ways.
function ladderSeeds(way: Way): LadderSeed[] {
  if (way === 'hand') {
    return registry.all().map((a) => ({
      id: a.id,
      accountId: a.id,
      name: a.name,
      rating: a.rating,
      games: a.ratedGames,
      createdAt: a.createdAt,
    }));
  }
  if (way === 'forge') {
    return forgeStore.listForgeRatings().map((r) => ({
      id: r.accountId,
      accountId: r.accountId,
      name: registry.findById(r.accountId)?.name ?? null,
      rating: r.rating,
      games: r.games,
    }));
  }
  return botStore.listBotRatings(way === 'bot' ? 'live' : 'arena').map((r) => {
    const bot = botStore.getBot(r.botId);
    const owner = registry.findById(r.accountId)?.name ?? null;
    return {
      id: r.botId,
      accountId: r.accountId,
      // A bot whose row outlived it, or whose owner is gone, does not place.
      name: bot && owner !== null ? bot.name : null,
      owner,
      ...(bot ? { championId: bot.championId } : {}),
      rating: r.rating,
      games: r.games,
      ...(bot ? { createdAt: bot.createdAt } : {}),
    };
  });
}

// What the match log or the bots' Records say of every subject on a way.
function wayStatsFor(way: Way): Map<string | number, WayStats> {
  if (way === 'bot' || way === 'arena') {
    const out = new Map<string | number, WayStats>();
    for (const r of botStore.listBotRatings(way === 'bot' ? 'live' : 'arena')) {
      const bot = botStore.getBot(r.botId);
      if (!bot) continue;
      out.set(r.botId, botWayStats(listEntries(botStore, r.botId), way, bot.championId));
    }
    return out;
  }
  return new Map<string | number, WayStats>(wayStatsOf(matchLog, way));
}

const WAYS: readonly Way[] = ['hand', 'bot', 'arena', 'forge'];
function wayParam(rawUrl: string | undefined): Way | null {
  const way = new URLSearchParams((rawUrl ?? '').split('?')[1] ?? '').get('way') ?? 'hand';
  return (WAYS as readonly string[]).includes(way) ? (way as Way) : null;
}

// The same, for the owner asking about themselves: it adds the address
// they registered with and whether it is confirmed, which nobody else may
// see. /api/account/:id stays on describeAccount for exactly that reason.
function describeSelf(a: Account): unknown {
  // The ember balance rides the account's own sheet (ADR 0017): it is
  // spent in the Forge and in the Academy both, so it belongs to neither
  // of them and to the account instead. Asking refreshes the weekly
  // grant, like every other Forge surface does.
  refreshWeeklyGrant(forgeDeps, a.id);
  return {
    ...selfAccount(a),
    progress: a.progress,
    profile: buildProfile(matchLog, a.id),
    embers: forgeStore.creditBalance(a.id),
    embersPerWeek: envNumber('EMBERS_PER_WEEK', EMBERS_PER_WEEK),
  };
}

// Issues a fresh confirmation link and mails it. Deliberately not awaited
// by its callers: a slow relay must not hold a registration open, and the
// account works perfectly well unconfirmed (ADR 0007).
async function sendConfirmation(account: Account): Promise<void> {
  if (!account.email || account.email.confirmed) return;
  const token = tokens.issue('confirm', account.id, account.email.address, Date.now());
  const sent = await mailer.send(
    confirmMail(
      account.email.address,
      account.name,
      confirmUrl(ORIGIN, token.token),
      CONFIRM_TTL_MS,
    ),
  );
  // The address is a player's and stays out of the log; the id is enough
  // to find them if someone reports never getting their mail.
  if (!sent) console.error(`confirmation mail not delivered for account ${account.id}`);
}

function send(clientId: number, msg: ServerMsg): void {
  const c = clients.get(clientId);
  if (!c || c.ws.readyState !== c.ws.OPEN) return;
  if (msg.t === 'match_start') queueMicrotask(() => recordSocial(() => meetPlayers(c)));
  const text = JSON.stringify(msg);
  meter.sent(text.length);
  c.textBytes += text.length;
  c.ws.send(text);
}

// The match_start block carrying the forged definitions, when the match
// has any: sent at setup, on rejoin, and to spectators alike, so every
// mirror world can resolve a forged champion before its first snapshot.
// Each definition rides with its sealed asset pointers (model path, weapon
// family, display tuning), so every client in the match can load the
// generated model instead of the procedural figure.
function forgedPayload(match: Match): {
  forged?: ForgedChampionDef[];
  forgedAssets?: Record<string, ForgedMatchAssets>;
} {
  if (match.forgedDefs.length === 0) return {};
  return {
    forged: [...match.forgedDefs],
    forgedAssets: forgedMatchAssets(forgeStore, match.forgedDefs),
  };
}

// The match's team count on match_start (ADR 0030), absent for the 5v5's
// two so its wire does not change.
function teamsPayload(match: Match): { teams?: number; snow?: number[] } {
  const drifts = match.sim.drifts?.flatMap((d) => [round2(d.x), round2(d.z)]);
  return {
    ...(match.sim.teamCount === TWO_TEAMS ? {} : { teams: match.sim.teamCount }),
    ...(drifts ? { snow: drifts } : {}),
  };
}

// Both queues (classic and Forge) start their matches the same way; the
// flag only decides which ladder the result will move.
function onMatchReady(forge: boolean) {
  return (picks: MatchPick[], source: MatchSource) => {
    const id = nextMatchId++;
    const seed = (Date.now() % 2_000_000_000) + id;
    // The ranked pool fills before house bots (docs/design/bots.md): every
    // ranked bot whose account holds no seat here is a candidate, seated
    // from the seed, rated on its account's live way at the end
    // (server/ranked_pool.ts).
    const pool = rankedPool(
      picks,
      botStore.listDeposited(),
      (accountId) => registry.findById(accountId)?.name,
      (cid) => clients.get(cid)?.accountId,
    );
    // A public match of Guests alone meets the Gentle player on the enemy
    // lane seats (server/guests.ts): a newcomer's fair first fight. Read
    // off the picks, which say whose each seat is, so an account whose
    // socket closed during the select still counts.
    const gentle = gentleTeams(source === 'queue' && !forge, picks);
    const seated = fillWithBots(picks, seed, TEAM_SIZE, pool, gentle);
    const match = new Match(seed, seated, snowsOn(new Date()));
    // The bot seats played for an account, read off the picks, so a seat
    // whose player left during the select keeps its bot's Record
    // (server/bot_record_seats.ts).
    const botSeats = botSeatsOf(
      seated,
      (i) => match.unitIdOfPick(i),
      (cid) => clients.get(cid)?.accountId,
    );
    // A seat whose player left during the select is its bot's from the
    // first tick (server/select_absent.ts).
    const gone = leaveAbsentToBots(match, id, picks, (cid) => clients.has(cid), rejoins);
    const entry: MatchEntry = {
      match,
      endedAt: null,
      failures: 0,
      abandonedAt: null,
      // A Guest seated by hand makes it unrated for everyone (ADR 0024).
      ratedEligible: ratedWithGuests(source === 'queue', picks),
      forge,
      botSeats,
      publicQueue: source === 'queue' && !forge,
      challenge:
        source === 'lobby' &&
        picks.length === 2 &&
        !!picks[0]?.lobby &&
        matchmaker.isDuel(picks[0].lobby),
      dropIns: new Set(),
      skins: new SkinCount(),
      queue: forge ? 'forge' : source === 'queue' ? 'public' : 'lobby',
      reported: new Set(),
      ledger: new PlayLedger(),
      // Only the classic public queue scores (ADR 0027): a private lobby
      // would be a points machine. The Gentle teams decided above stay with
      // it: a seat facing the Gentle player earns half.
      points: source === 'queue' && !forge ? new MatchPoints(match.sim, gentle) : null,
      lobbyOfUnit: lobbyOfUnits(picks, (i) => match.unitIdOfPick(i)),
    };
    matches.set(id, entry);
    for (const p of picks) {
      const c = clients.get(p.clientId);
      if (!c || gone.has(p.clientId)) continue;
      c.matchId = id;
      const player = match.players.get(p.clientId);
      if (player) {
        send(p.clientId, {
          t: 'match_start',
          selfUnitId: player.unitId,
          team: p.team,
          ...(player.coach ? { coach: true as const } : {}),
          ...forgedPayload(match),
          ...teamsPayload(match),
          ...seatTags(entry, player.unitId),
        });
      }
    }
    console.log(`match ${id} started with ${picks.length} player(s)${forge ? ' (forge)' : ''}`);
    if (![...match.players.keys()].some((cid) => clients.has(cid))) {
      entry.abandonedAt = Date.now();
      console.log(`match ${id} abandoned: holding for rejoin grace`);
    }
    // The Matchmaker learns which match a private lobby plays (ADR 0036).
    return id;
  };
}

// A Guest picks from what a fresh account holds (ADR 0024).
function collectionOfClient(c: Client): string[] {
  return c.guest ? [...STARTER_COLLECTION] : registry.collection(c.accountId);
}

// Whose seat a client is, for both queues' picks (the matchmaker asks as a
// select starts): the account's id, negative for a Guest.
function accountOfClient(clientId: number): number | null {
  return clients.get(clientId)?.accountId ?? null;
}

// The skin an owner may wear (server/skin_door.ts), from their record.
function wearable(owner: number, championId: string, skin: number): number {
  return skinDoor((id) => {
    const player = (isGuestId(id) ? guests : registry).findById(id);
    return player ? (player.progress ?? history(matchLog, id)) : null;
  })(owner, championId, skin);
}

function finishProgress(owner: number, result: Finish): void {
  const store = isGuestId(owner) ? guests : registry;
  const player = store.findById(owner);
  if (!player) return;
  const progress = player.progress ?? history(matchLog, owner);
  const now = Date.now();
  complete(progress, result, now);
  store.setProgress(owner, progress);
  recordSocial(() => {
    const told = community.finish(owner, result, now, progress.last);
    commons.finished(owner, result, told, now);
  });
}

// Takedowns toward a champion's earned skin, when no match result carries
// them: a seat left early, or a match that pays no points.
function countSkin(owner: number, championId: string, takedowns: number, mode: Mode): void {
  const store = isGuestId(owner) ? guests : registry;
  const player = store.findById(owner);
  if (!player || !Object.hasOwn(CHAMPIONS, championId)) return;
  const progress = player.progress ?? history(matchLog, owner);
  countTakedowns(progress, championId, takedowns, Date.now(), mode);
  store.setProgress(owner, progress);
}

// A 5v5 seat's champion and takedowns, when a person played it.
function seatTakedowns(client: Client, entry: MatchEntry) {
  const p = entry.match.players.get(client.id);
  if (!p || p.coach) return null;
  const u = entry.match.sim.units.get(p.unitId);
  if (!u?.championId) return null;
  return { champion: u.championId, total: u.kills + u.assists, played: p.stats.orders > 0 };
}

// A seat left or lost before the end still counts.
function countSeat(client: Client, entry: MatchEntry): void {
  const seat = seatTakedowns(client, entry);
  if (!seat?.played) return;
  const fresh = entry.skins.take(client.accountId, seat.total);
  if (fresh > 0) countSkin(client.accountId, seat.champion, fresh, 'classic');
}

// The seat is theirs from here on: what it had scored before is not.
function takenSeat(client: Client, entry: MatchEntry): void {
  const seat = seatTakedowns(client, entry);
  if (seat) entry.skins.seated(client.accountId, seat.total);
}

// Somebody's match is on their screen, for the Commons.
function tellStarted(owner: number, place: Place, champion: string): void {
  recordSocial(() => commons.started(owner, place, champion, Date.now()));
}

// Points land on the account or the Guest behind the seat (ADR 0027).
function bankPoints(owner: number, delta: number): number | null {
  return isGuestId(owner)
    ? guests.addPoints(owner, delta, Date.now())
    : registry.addPoints(owner, delta);
}

// Every human's line on the ladder of points: the accounts and the Guests
// that have any (server/points_ladder.ts).
function pointsEntries(): PointsEntry[] {
  const out: PointsEntry[] = [];
  for (const a of registry.all()) {
    const points = a.points ?? 0;
    if (points > 0) out.push({ key: a.id, name: a.name, points, guest: false, since: a.createdAt });
  }
  for (const g of guests.all()) {
    if (g.points > 0) {
      out.push({ key: g.id, name: g.name, points: g.points, guest: true, since: g.createdAt });
    }
  }
  return out;
}

// The skin a client may wear (server/skin_door.ts), for the 5v5 selects.
function skinOfClient(clientId: number, championId: string, skin: number): number {
  const owner = accountOfClient(clientId);
  return owner === null
    ? refuseEarned(clientId, championId, skin)
    : wearable(owner, championId, skin);
}

const matchmaker = new Matchmaker(send, onMatchReady(false), undefined, {
  resolveAccount: accountOfClient,
  resolveSkin: skinOfClient,
  // A private lobby's party queues only when no member present is still
  // locked out of the queue for leaving a rated match.
  queueLockedMs: (accountId) => rejoins.queueLockRemaining(accountId, Date.now()),
  // What this client may pick of the roster (ADR 0018): its collection
  // plus the week's rotation. A client with no account picks nothing here
  // anyway, so answering null for one leaves the wall to the account wall.
  resolvePlayable: (clientId) => {
    const c = clients.get(clientId);
    if (!c) return null;
    return playableAt(collectionOfClient(c), Date.now());
  },
  // Bot seats (ADR 0013): the resolver is the account boundary, answering
  // with the seat when THIS client owns the bot, re-validated so a stored
  // playbook that predates a validator tightening never reaches a match.
  resolveBot: (clientId, botId) => {
    const c = clients.get(clientId);
    if (!c) return null;
    const bot = botStore.getBot(botId);
    if (!bot || bot.accountId !== c.accountId) return null;
    const v = validatePlaybook(bot.playbook);
    if (!v.ok) return null;
    return {
      name: bot.name,
      championId: bot.championId,
      sigils: bot.sigils,
      skin: bot.skin,
      playbook: v.def,
      botId: bot.id,
      version: bot.version,
    };
  },
});
// The Forge queue (plan-forge phase 6): a second matchmaker whose selects
// offer forged champions. The resolver is the account boundary: the
// owner's finalized champions and anyone's shared ones (the gallery rule,
// server/gallery.ts), re-validated so a stored def that predates a
// validator tightening cannot reach match setup (where the registry
// throws on invalid input).
const forgeMatchmaker = new Matchmaker(send, onMatchReady(true), undefined, {
  forge: true,
  resolveAccount: accountOfClient,
  resolveSkin: skinOfClient,
  // What this client may pick of the roster (ADR 0018): its collection
  // plus the week's rotation. A client with no account picks nothing here
  // anyway, so answering null for one leaves the wall to the account wall.
  resolvePlayable: (clientId) => {
    const c = clients.get(clientId);
    if (!c) return null;
    return playableAt(collectionOfClient(c), Date.now());
  },
  resolveForged: (clientId, championId) => {
    const c = clients.get(clientId);
    if (!c) return null;
    const row = forgeStore.getForged(championId);
    if (!row || !canPlayForged(row, c.accountId)) return null;
    return validateForged(row.def).ok ? row.def : null;
  },
});
// Every pre-match surface acts on both queues: a message routes to the one
// holding the client and no-ops on the other.
const matchmakers = [matchmaker, forgeMatchmaker];
// The private lobby's budgets per connection (server/code_guess.ts): wrong
// codes, lobbies opened, Guest names changed. In memory only.
const codeGuard = new CodeGuard();
// The private lobby's doors on the socket (server/lobby_doors.ts): the
// lobbies live on the classic matchmaker, and a Forge-queue seat is given
// up on the way in, like any other queue switch.
const lobbyDoors = {
  lobbies: matchmaker,
  guard: codeGuard,
  leaveOthers: (clientId: number, now: number) => forgeMatchmaker.removeEverywhere(clientId, now),
  send,
  opened: (owner: number, now: number) => recordSocial(() => commons.openedLobby(owner, now)),
};

// The battle royale's sim builder (ADR 0031), on the Wanderseed this
// process reads once (server/planet.ts), on first use.
const royaleFactory: RoyaleSimFactory = royaleSimFactory(planet);

// Who ever banked a battle royale award: everyone else is a newcomer,
// whose escorts come down gentle first (server/royale_join.ts).
const royaleVeterans = RoyaleVeterans.atFile(path.join(DATA_DIR, 'royale_veterans.json'));

// The battle royale (ADR 0031, server/royale_service.ts): its matches run
// beside the 5v5's, each counted against MAX_MATCHES by its weight.
const royale = new RoyaleService({
  send,
  client: (id) => clients.get(id),
  pace: (id) => clients.get(id)?.pace,
  factory: royaleFactory,
  newMatchId: () => nextMatchId++,
  newSeed: (id) => (Date.now() % 2_000_000_000) + id,
  capacityLeft: () => MAX_MATCHES - matches.size - royale.load() - thornfray.load(),
  leaveQueues: leaveClassicQueues,
  seatedElsewhere: (owner) => thornfray.holds(owner) || playsClassic(owner),
  blocked: (a, b): boolean => community.blocked(a, b),
  bank: (owner, delta) => {
    royaleVeterans.noteBanked(owner);
    return bankPoints(owner, delta);
  },
  // The Respawn best on the line behind the seat (ADR 0033).
  raiseBest: (owner, tally) =>
    isGuestId(owner)
      ? guests.raiseBest(owner, tally, Date.now())
      : registry.raiseBest(owner, tally),
  newcomer: (owner) => isRoyaleNewcomer(royaleVeterans, owner),
  wearable: (owner, championId, skin) => wearable(owner, championId, skin),
  countTakedowns: countSkin,
  earnSoloCrest: (owner, championId) => {
    const store = isGuestId(owner) ? guests : registry;
    const player = store.findById(owner);
    if (!player) return;
    const progress = player.progress ?? history(matchLog, owner);
    const award = earnSoloCrest(progress, championId, Date.now());
    if (award) store.setProgress(owner, progress);
    return award;
  },
  finishProgress,
  started: tellStarted,
  appendSeat: (rec) => appendJsonl(SEATS_FILE, rec),
  seatOver: (clientId) => {
    const c = clients.get(clientId);
    if (c) clearSeatSamples(c);
  },
  saveReplay: (id, record) => {
    saveJsonAtomic(path.join(REPLAYS_DIR, `${id}.json`), record);
    pruneNumberedJson(REPLAYS_DIR, REPLAY_KEEP, heldReplayIds());
  },
  now: () => Date.now(),
  log: (line) => console.log(line),
  standing: true,
});

// Thornfray (ADR 0035, server/thornfray_service.ts): its gatherings and its
// matches beside the battle royale's, each round a sim built by the same
// factory, each match weighing one 5v5 match against MAX_MATCHES. Only the
// released games may be entered (a local stack may open a game in progress,
// server/thornfray_pool.ts).
const fraysOpen = thornfrayGames(process.env);
const thornfray = new ThornfrayService({
  send,
  client: (id) => clients.get(id),
  pace: (id) => clients.get(id)?.pace,
  factory: royaleFactory,
  games: fraysOpen,
  newMatchId: () => nextMatchId++,
  newSeed: (id) => (Date.now() % 2_000_000_000) + id,
  capacityLeft: () => MAX_MATCHES - matches.size - royale.load() - thornfray.load(),
  leaveQueues: leaveClassicQueues,
  seatedElsewhere: (owner) => royale.playing(owner) || playsClassic(owner),
  bank: (owner, delta) => {
    royaleVeterans.noteBanked(owner);
    return bankPoints(owner, delta);
  },
  newcomer: (owner) => isRoyaleNewcomer(royaleVeterans, owner),
  wearable: (owner, championId, skin) => wearable(owner, championId, skin),
  countTakedowns: countSkin,
  finishProgress,
  started: tellStarted,
  appendSeat: (rec) => appendJsonl(SEATS_FILE, rec),
  seatOver: (clientId) => {
    const c = clients.get(clientId);
    if (c) clearSeatSamples(c);
  },
  saveReplay: (id, record) => {
    saveJsonAtomic(path.join(REPLAYS_DIR, `${id}.json`), record);
    pruneNumberedJson(REPLAYS_DIR, REPLAY_KEEP, heldReplayIds());
  },
  now: () => Date.now(),
  log: (line) => console.log(line),
});

// The replays the prune keeps whatever their age: those a bot's Record
// still references, and the bouts of every Thornfray still running.
function heldReplayIds(): Set<number> {
  const held = botStore.heldReplayIds();
  for (const id of thornfray.heldReplayIds()) held.add(id);
  return held;
}

// A player leaves a live match FOR GOOD, by choice or by the AFK sweep:
// rated walk-out penalty and queue lockout when it applies, champion to a
// bot with NO seat reservation, team notice, abandon check. Reservations
// are for dropped connections only.
// One line per seat a person held, when it ends (server/seat_report.ts,
// PRIVACY.md): what the seat did, how long the match took to load, the
// measured round trip, and the connection's country. Coach seats and
// spectators write none. Never stops the game: a disk error is logged.
function reportSeat(client: Client, entry: MatchEntry, how: SeatEnd): void {
  if (entry.reported.has(client.id)) return;
  const p = entry.match.players.get(client.id);
  if (!p || p.coach) return;
  entry.reported.add(client.id);
  const u = entry.match.sim.units.get(p.unitId);
  const rec = buildSeatReport({
    at: Date.now(),
    how,
    queue: entry.queue,
    guest: client.guest,
    dropIn: entry.dropIns.has(client.accountId),
    mobile: client.mobile,
    browser: client.browser,
    system: client.system,
    country: client.country,
    stats: p.stats,
    tickCount: entry.match.sim.tickCount,
    unit: u
      ? { level: u.level, kills: u.kills, deaths: u.deaths, assists: u.assists, cs: u.cs }
      : null,
    pings: client.pings,
    gaps: client.gaps,
    fps: client.fps,
    quality: client.quality,
  });
  try {
    appendJsonl(SEATS_FILE, rec);
  } catch (err) {
    console.error('seat report append failed', err);
  }
  clearSeatSamples(client);
}

function walkOutOfMatch(
  client: Client,
  entry: MatchEntry,
  matchId: number,
  how: SeatEnd = 'menu',
): void {
  reportSeat(client, entry, how);
  countSeat(client, entry);
  client.matchId = null;
  rejoins.drop(client.accountId);
  // A private lobby's member gives up their seat in its match, and waits
  // in the lobby for the next one if they are in it.
  matchmaker.leftMatch(client.id, client.accountId, matchId, Date.now());
  // A coach walking out leaves nothing behind: the bot keeps playing, so
  // there is no leaver to punish.
  const coach = entry.match.players.get(client.id)?.coach === true;
  // A seat taken mid-match was never rated, so leaving it costs nothing.
  const droppedIn = entry.dropIns.has(client.accountId);
  const penalty = walkOutPenalty({
    ratedEligible: entry.ratedEligible,
    decided: entry.match.sim.winner !== null,
    coach,
    droppedIn,
    seats: [...entry.match.players.values()].map((p) => ({
      team: p.team,
      connected: clients.has(p.clientId),
    })),
  });
  const account = penalty > 0 ? registry.findById(client.accountId) : undefined;
  if (account) {
    // The walk-out costs the ladder it was climbing: the Forge queue's
    // own rating for a Forge match, the classic one otherwise. The
    // lockout is shared; leaving is leaving.
    if (entry.forge) forgeStore.penalizeForgeRating(account.id, penalty);
    else registry.penalize(account.id, penalty);
    rejoins.lockQueue(client.accountId, Date.now() + LEAVER_LOCKOUT_MS);
    console.log(`match ${matchId}: ${client.name} left a rated match (-${penalty}, queue locked)`);
  }
  const left = entry.match.handleDisconnect(client.id);
  if (left) tellSeat(entry, 'left', left, client.id);
  const anyConnected = [...entry.match.players.keys()].some((cid) => clients.has(cid));
  if (!anyConnected && entry.abandonedAt === null) {
    entry.abandonedAt = Date.now();
    console.log(`match ${matchId} abandoned: holding for rejoin grace`);
  }
}

// A socket leaves its match without walking out (its tab closed, or another
// tab took the connection over): a Thornfray's or a royale's seat, or a
// 5v5's, held for the account (server/classic_drop.ts). Not reaped on the
// spot: a held seat deserves a grace window, so an accidental reload can
// come back (the world loop reaps once the window closes). Runs once: the
// socket forgets the match, so its later close handler finds nothing.
function leaveMatchesOnDrop(client: Client, now: number): void {
  thornfray.disconnect(client);
  royale.disconnect(client);
  dropFromClassic(client, matches, rejoins, now, {
    report: (entry) => {
      reportSeat(client, entry, 'closed');
      countSeat(client, entry);
    },
    left: (entry, seat) => tellSeat(entry, 'left', seat, client.id),
    connected: (cid) => clients.has(cid),
    abandoned: (matchId) => console.log(`match ${matchId} abandoned: holding for rejoin grace`),
  });
}

// A seat changed hands: everyone else in the match reads who, the people
// playing and the spectators, and the scoreboard follows
// (server/seat_change.ts).
function tellSeat(
  entry: MatchEntry,
  change: SeatChange,
  seat: ChangedSeat & { coach?: boolean },
  about: number,
): void {
  for (const s of matchSeatSends(entry.match, change, seat, about)) send(s.to, s.msg);
}

// What the drop-in rule and the landing's presence line read of the live
// matches (server/drop_in.ts).
function dropInCandidates(): DropInCandidate[] {
  const out: DropInCandidate[] = [];
  for (const [matchId, entry] of matches) {
    let humans = 0;
    for (const p of entry.match.players.values()) if (clients.has(p.clientId)) humans += 1;
    out.push({
      matchId,
      time: entry.match.sim.time,
      humans,
      openSeats: entry.match.openBotSeats,
      joinable: entry.publicQueue && entry.endedAt === null && entry.abandonedAt === null,
    });
  }
  return out;
}

// A newcomer takes a bot's seat in the liveliest joinable match (ADR
// 0025). False when there is none, and the caller queues them instead.
function dropInto(client: Client): boolean {
  const matchId = chooseDropIn(dropInCandidates());
  if (matchId === null) return false;
  const entry = matches.get(matchId);
  if (!entry) return false;
  for (const mm of matchmakers) mm.removeEverywhere(client.id);
  const seat = entry.match.takeBotSeat(client.id, client.name);
  if (!seat) return false;
  client.matchId = matchId;
  takenSeat(client, entry);
  entry.dropIns.add(client.accountId);
  // A Guest seated by hand makes the match unrated for everyone (ADR
  // 0024), whenever it sits down.
  if (client.guest) entry.ratedEligible = false;
  // A ranked bot handing its seat over plays no more of this match: no
  // rating and no Record for a game a person finished for it.
  if (seat.pool) entry.botSeats.delete(seat.unitId);
  send(client.id, {
    t: 'match_start',
    selfUnitId: seat.unitId,
    team: seat.team,
    dropIn: true,
    ...forgedPayload(entry.match),
    ...teamsPayload(entry.match),
    ...seatTags(entry, null),
  });
  tellSeat(entry, 'joined', { name: client.name, team: seat.team }, client.id);
  console.log(`match ${matchId}: ${client.name} dropped in on team ${seat.team}`);
  return true;
}

// --- HTTP: auth, the meta API, the static client ---

// Secure cookies need a secure context. Production is always HTTPS behind
// Caddy; dev is http://localhost, which browsers already treat as secure,
// so the flag is safe to set there too. A plain-http deployment on a bare
// IP is the only case that has to go without.
function cookieSecure(req: http.IncomingMessage): boolean {
  if ((req.headers['x-forwarded-proto'] ?? '').toString().split(',')[0]?.trim() === 'https') {
    return true;
  }
  const host = (req.headers.host ?? '').split(':')[0];
  return host === 'localhost' || host === '127.0.0.1' || host === '::1';
}

// The account behind a request, or undefined. Every use rolls the session
// forward in memory (server/sessions.ts explains why that is not a write).
function accountForRequest(req: http.IncomingMessage, now: number): Account | undefined {
  const id = parseCookies(req.headers.cookie).get(COOKIE_NAME);
  if (!id) return undefined;
  const session = sessions.resolve(id, now);
  if (!session) return undefined;
  const account = registry.findById(session.accountId);
  if (!account) return undefined;
  sessions.touch(id, now);
  registry.touch(account.id, now);
  return account;
}

// The Guest behind a request's cookie (ADR 0024), rolled forward, or
// undefined.
function guestForRequest(req: http.IncomingMessage, now: number): Guest | undefined {
  const token = parseCookies(req.headers.cookie).get(GUEST_COOKIE);
  return token ? guests.resolve(token, now) : undefined;
}

// The Guest a request arrives as (ADR 0033): the one its cookie holds, or
// a new one handed out. The cookie is set again either way, so it lasts a
// year from the last visit rather than the first (ADR 0027).
function handGuest(req: http.IncomingMessage, res: http.ServerResponse, now: number): Guest {
  const { token, guest } = guests.arrive(parseCookies(req.headers.cookie).get(GUEST_COOKIE), now);
  addCookie(
    res,
    serializeCookie(GUEST_COOKIE, token, {
      maxAgeS: GUEST_COOKIE_MAX_AGE_S,
      secure: cookieSecure(req),
    }),
  );
  return guest;
}

// Who is reading the ladder of points, if anyone: the account when the
// browser holds both cookies, as on the socket.
function pointsReader(req: http.IncomingMessage, now: number): PointsReader | null {
  const account = accountForRequest(req, now);
  if (account) return { key: account.id, name: account.name, guest: false, named: true };
  const guest = guestForRequest(req, now);
  return guest ? { key: guest.id, name: guest.name, guest: true, named: guest.named } : null;
}

function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

// Bodies here are tiny (a name and a password); anything larger is not a
// login and is dropped rather than buffered.
const MAX_BODY_BYTES = 2048;

async function readJsonBody(
  req: http.IncomingMessage,
  // Auth bodies are tiny; a forged draft is the one legitimate big body
  // and its route says so explicitly.
  maxBytes = MAX_BODY_BYTES,
): Promise<Record<string, unknown> | null> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > maxBytes) return null;
    chunks.push(chunk as Buffer);
  }
  try {
    const parsed: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    return typeof parsed === 'object' && parsed !== null
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

// Adds one Set-Cookie without dropping any already on the response. A
// registration that came back from Discord sets two (the new session, and
// the spent ticket being cleared), and setHeader would have kept only the
// last one written.
function addCookie(res: http.ServerResponse, cookie: string): void {
  const existing = res.getHeader('set-cookie');
  const already = Array.isArray(existing) ? existing : existing ? [String(existing)] : [];
  res.setHeader('set-cookie', [...already, cookie]);
}

function openSession(res: http.ServerResponse, req: http.IncomingMessage, account: Account): void {
  const session = sessions.create(account.id, Date.now());
  addCookie(
    res,
    serializeCookie(COOKIE_NAME, session.id, {
      maxAgeS: Math.floor(SESSION_TTL_MS / 1000),
      secure: cookieSecure(req),
    }),
  );
}

const friends = new FriendService(
  registry,
  matchLog,
  (id, code) => matchmaker.hostsOpenLobby(id, code, Date.now()),
  (id) => Array.from(clients.values()).some((c) => c.accountId === id),
);

function keepGuest(id: number): void {
  const player = guests.findById(id);
  if (player && !player.progress) guests.setProgress(id, { champions: {} });
}

const community = new CommunityService(path.join(DATA_DIR, 'community.sqlite3'), {
  onBlock: () => royale.revokeBlocked(),
  find: (id) => (id < 0 ? guests.findById(id) : registry.findById(id)),
  ladder: () => placedLines(pointsEntries()),
  accountByName: (name) => registry.byCurrentName(foldName(name))?.id,
  remindersAllowed: (id) => !!DISCORD?.guild && !!registry.findById(id)?.discord,
  keepGuest,
  transferLink: (a, b, accepted) => {
    const from = registry.findById(a),
      to = registry.findById(b);
    if (!from || !to || !changeContacts(from, to, 'request')) return false;
    const ok = !accepted || changeContacts(to, from, 'accept');
    if (!ok) changeContacts(from, to, 'remove');
    registry.contactsChanged();
    return ok;
  },
  accountFriends: (id, now) => {
    const a = registry.findById(id);
    return a ? friends.view(a, now, true) : undefined;
  },
  accountAction: (id, other, action, now) => {
    const a = registry.findById(id),
      b = registry.findById(other);
    return !!a && !!b && friends.update(a, { action, name: b.name }, now);
  },
  playing: (id) => playsClassic(id) || royale.playing(id) || thornfray.holds(id),
  reserve: (a, b, key, now) => {
    if (
      matches.size + royale.load() + thornfray.load() >= MAX_MATCHES ||
      !codeGuard.mayCreate(key, now, matchmaker.openLobbiesFrom(key, null))
    )
      return null;
    const code = matchmaker.reserveDuel(a, b, key, now);
    if (code) codeGuard.issued(code, now);
    return code;
  },
  recentAccounts: (id) => recentTeam(matchLog, id),
});
guests.reserveThrough(community.minimumId());

// The Commons (CONTEXT.md, server/commons.ts): the public chat of the
// landing and the home, in the community's store.
const commons = new CommonsService(path.join(DATA_DIR, 'community.sqlite3'), {
  find: (id) => (id < 0 ? guests.findById(id) : registry.findById(id)),
  profile: (id) => community.publicProfile(id),
  blocked: (a, b) => community.blocked(a, b),
  blockMark: () => community.blockMark(),
  keepGuest,
  open: (now) => {
    const at = chooseDropIn(dropInCandidates());
    const fives = at === null ? undefined : matches.get(at)?.match.players.values();
    return [
      ...community.openToDuels(now).map((id) => ({
        place: 'classic' as const,
        owners: [id],
        duel: true as const,
      })),
      { place: 'classic', owners: matchmaker.queuedAccounts() },
      {
        place: 'classic',
        owners: [...(fives ?? [])].flatMap((p) => clients.get(p.clientId)?.accountId ?? []),
        playing: true,
      },
      { place: 'respawn', owners: royale.openToJoin(), playing: true },
      ...thornfray.openGatherings(),
    ];
  },
  callable: ['classic', 'respawn', ...fraysOpen.map((g) => g.id)],
  writing: process.env.CHAT_WRITING?.trim().toLowerCase() !== 'off',
  log: (line) => console.log(line),
});
if (DISCORD?.guild) {
  const token = DISCORD.guild.botToken;
  let sending = false;
  setInterval(async () => {
    if (sending) return;
    sending = true;
    try {
      const reminder = community.takeReminder(Date.now());
      if (!reminder) return;
      const target = registry.findById(reminder.owner)?.discord?.id;
      if (target && !(await sendEventReminder(token, target, reminder.event, ORIGIN)))
        console.warn('An event reminder could not be delivered.');
    } catch {
      console.warn('Event reminders unavailable.');
    } finally {
      sending = false;
    }
  }, 5000).unref();
}
const roomPrefix = `${randomBytes(12).toString('hex')}-`;
function roomSeats(id: number) {
  const m =
    matches.get(id)?.match ?? royale.matches.get(id)?.match ?? thornfray.entries.get(id)?.match;
  return m
    ? [...m.players.values()].flatMap((p) => {
        const c = clients.get(p.clientId);
        return c && c.matchId === id
          ? [{ id: c.accountId, cid: c.id, name: c.name, team: p.team }]
          : [];
      })
    : [];
}
// Community storage failures must never interrupt a match or its rewards.
function recordSocial(write: () => void) {
  try {
    write();
  } catch {
    console.error('Community update unavailable');
  }
}
function meetPlayers(c: Client) {
  if (c.matchId === null) return;
  const seats = roomSeats(c.matchId);
  if (!seats.some((s) => s.cid === c.id)) return;
  community.meet(
    roomPrefix + c.matchId,
    c.accountId,
    seats.map((s) => s.id),
    Date.now(),
  );
}
function talk(c: Client, raw: unknown, now: number) {
  if (c.matchId === null || !community.allow(c.accountId, 'chat', now, 1000)) return;
  const seats = roomSeats(c.matchId);
  const own = seats.find((s) => s.cid === c.id);
  if (!own) return;
  const solo = royale.matches.get(c.matchId)?.match.crew === 1 || thornfray.entries.has(c.matchId);
  const line = chatLine(raw, solo);
  if (!line) return;
  for (const seat of seats) {
    if (!line.all && seat.team !== own.team) continue;
    if (community.blocked(c.accountId, seat.id)) continue;
    send(seat.cid, {
      t: 'chat',
      from: c.name,
      team: own.team,
      text: line.all ? `[All] ${line.text}` : line.text,
    });
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const url = (req.url ?? '/').split('?')[0]!;

    // The blanket meta-API rate limit, in front of everything /api
    // including the sign-in routes: a script pays here before any route
    // does work. Static files and the socket upgrade are not metered.
    if (url.startsWith('/api/')) {
      const address = clientAddress(req.headers, req.socket.remoteAddress, EDGE);
      const reads = url === COMMONS_ROUTE && req.method === 'GET';
      if (!(reads ? commonsReads : apiLimiter).allow(address, Date.now())) {
        res.setHeader('retry-after', '60');
        sendJson(res, 429, { error: 'Too many requests; slow down.' });
        return;
      }
    }

    // --- auth: the only routes reachable without a session ---
    if (url === '/api/register' || url === '/api/login') {
      if (req.method !== 'POST') {
        sendJson(res, 405, { error: 'use POST' });
        return;
      }
      const body = await readJsonBody(req);
      const name = typeof body?.name === 'string' ? body.name.trim() : '';
      const password = typeof body?.password === 'string' ? body.password : '';
      const email = typeof body?.email === 'string' ? body.email.trim() : '';
      const now = Date.now();
      // Both keys, so neither a word list at one name nor one machine
      // sweeping many names gets a free run (server/login_throttle.ts).
      const keys = [
        accountKey(foldName(name)),
        addressKey(clientAddress(req.headers, req.socket.remoteAddress, EDGE)),
      ];
      const wait = logins.retryAfterAny(keys, now);
      if (wait > 0) {
        res.setHeader('retry-after', String(Math.ceil(wait / 1000)));
        sendJson(res, 429, {
          error: `Too many attempts. Try again in ${Math.ceil(wait / 1000)}s.`,
        });
        return;
      }
      if (url === '/api/register') {
        // The Guest this browser played as, when it did (ADR 0027): the
        // new account takes its points and may take its chosen name, and
        // the Guest is retired, so one browser's line becomes one account.
        const guest = guestForRequest(req, now);
        const created = registry.register(name, password, email, now, guestClaim(guest));
        if (!created.ok) {
          // A taken name is not a failed credential guess, but it is still
          // an attempt: rate it, or the signup form becomes the oracle the
          // login form refuses to be.
          for (const key of keys) logins.recordFailure(key, now);
          // "Taken" for an address says an account exists on it, which is
          // the same disclosure the login form refuses to make. It is
          // unavoidable: uniqueness cannot be enforced without saying so.
          // The throttle above is what keeps it from being enumerable.
          sendJson(res, 409, { error: REGISTER_ERRORS[created.error] });
          return;
        }
        for (const key of keys) logins.recordSuccess(key);
        if (guest) {
          recordSocial(() => {
            community.claim(guest.id, created.value.id);
            commons.claim(guest.id, created.value.id);
          });
          guests.retire(guest.id);
          addCookie(res, clearCookie(GUEST_COOKIE, { secure: cookieSecure(req) }));
          // Its private lobbies know the person under the new account.
          matchmaker.renameMember(guest.id, created.value.id, now);
        }
        openSession(res, req, created.value);
        sendJson(res, 200, selfAccount(created.value));
        // Not awaited: the account is usable now, the link can arrive when
        // it arrives, and a broken relay must not break registration.
        void sendConfirmation(created.value);
        return;
      }
      const account = registry.authenticate(name, password);
      if (!account) {
        for (const key of keys) logins.recordFailure(key, now);
        // One message for an unknown name and for a wrong password: the
        // answer must not tell an attacker which names exist.
        sendJson(res, 401, { error: 'Wrong name or password.' });
        return;
      }
      for (const key of keys) logins.recordSuccess(key);
      registry.touch(account.id, now);
      openSession(res, req, account);
      sendJson(res, 200, selfAccount(account));
      return;
    }

    // What may be picked, and what the rest costs (ADR 0018). In front of
    // the wall because the offline practice match has to draw the same
    // wall as the rest of the game and runs without an account: a visitor
    // gets exactly what a fresh account gets, the starter collection and
    // the week's rotation, so the practice match stops being the one place
    // the whole roster is open. Signed in, it answers for the account.
    // Nothing here is anybody's: champion ids, a table of prices, and a
    // balance that is the caller's own or zero.
    // Only the owner can equip an earned frame.
    if (url === '/api/progress/frame' && req.method === 'POST') {
      if (crossSiteRequest(req.headers['sec-fetch-site'])) {
        sendJson(res, 403, { error: 'cross-site' });
        return;
      }
      const body = await readJsonBody(req);
      const now = Date.now();
      const player = accountForRequest(req, now) ?? guestForRequest(req, now);
      const progress = player?.progress;
      const frame = progress?.missions?.frames.find((f) => f === body?.frame);
      if (!player || !progress?.missions || !frame) {
        sendJson(res, 403, { error: 'Frame unavailable.' });
        return;
      }
      progress.missions.equipped = frame;
      (isGuestId(player.id) ? guests : registry).setProgress(player.id, progress);
      sendJson(res, 200, { frame });
      return;
    }
    if (url === '/api/progress' && req.method === 'GET') {
      const now = Date.now();
      const player = accountForRequest(req, now) ?? guestForRequest(req, now);
      const progress = player?.progress ?? history(matchLog, player?.id ?? -1);
      const soloResume =
        player && !holdsClassic(player.id) ? royale.soloResume(player.id) : undefined;
      sendJson(res, 200, soloResume ? { ...progress, soloResume } : progress);
      return;
    }
    if (url === '/api/guest') {
      if (req.method !== 'POST') {
        sendJson(res, 405, { error: 'use POST' });
        return;
      }
      if (crossSiteRequest(req.headers['sec-fetch-site'])) {
        sendJson(res, 403, { error: 'cross-site' });
        return;
      }
      sendJson(res, 200, { name: handGuest(req, res, Date.now()).name });
      return;
    }

    // A Guest's name on the ladder (ADR 0027): the account name rules and
    // the word filter, free among the accounts and the other Guests alike,
    // and every refusal says why. An account's line wears its account's
    // name, so the route is the Guest's alone.
    if (url === '/api/ladder/name') {
      if (req.method !== 'POST') {
        sendJson(res, 405, { error: 'use POST' });
        return;
      }
      const now = Date.now();
      if (accountForRequest(req, now)) {
        sendJson(res, 409, { error: 'Your name on the ladder is your account name.' });
        return;
      }
      // A budget of name changes per connection (server/code_guess.ts).
      const key = budgetKey(clientAddress(req.headers, req.socket.remoteAddress, EDGE));
      // The rename is charged before the body is read, in one step with
      // the check, and given back when it does not happen, so renames
      // begun together cannot overrun the budget.
      if (!codeGuard.tryRename(key, now)) {
        sendJson(res, 429, { error: NAME_LIMIT_MESSAGE });
        return;
      }
      let kept = false;
      let named: ReturnType<typeof guests.setName>;
      try {
        const guest = guestForRequest(req, now);
        const body = await readJsonBody(req);
        const name = typeof body?.name === 'string' ? body.name.trim() : '';
        named = guest
          ? guests.setName(guest.id, name, now, (fold) => registry.holdsName(fold))
          : { ok: false, error: 'unknown_guest' };
        kept = named.ok;
      } finally {
        if (!kept) codeGuard.refundRename(key, now);
      }
      if (!named.ok) {
        sendJson(res, 409, { error: guestNameMessage(named.error) });
        return;
      }
      // The new name reaches the Guest's open sockets and its private
      // lobbies at once.
      for (const c of clients.values()) {
        if (c.accountId === named.value.id) c.name = named.value.name;
      }
      matchmaker.renameLive(named.value.id, named.value.name, now);
      sendJson(res, 200, { name: named.value.name });
      return;
    }

    // Who is playing right now, for the landing's line over its button
    // (ADR 0025): counts only, no names.
    if (url === '/api/public/presence') {
      sendJson(res, 200, {
        ...presenceOf(dropInCandidates(), matchmaker.queuedCount),
        royale: royale.presence(),
        thornfray: thornfray.presence(),
      });
      return;
    }

    if (url === '/api/collection') {
      const now = Date.now();
      const me = accountForRequest(req, now);
      sendJson(res, 200, {
        laurels: me ? registry.laurels(me.id) : 0,
        collection: me ? registry.collection(me.id) : [...STARTER_COLLECTION],
        rotation: rotationAt(now),
        prices: CHAMPION_PRICES,
      });
      return;
    }

    // A practice match's end, from the browser that ran it
    // (src/net/practice_report.ts, PRIVACY.md): the scoreboard of a match
    // against house bots, nothing that names anyone. No session, since
    // most practice matches are a visitor's. The parse is strict and a
    // report that is not one is dropped; the client never waits on the
    // answer either way.
    if (url === '/api/practice/report') {
      if (req.method !== 'POST') {
        sendJson(res, 405, { error: 'use POST' });
        return;
      }
      const report = parsePracticeReport(await readJsonBody(req, 8192));
      if (report) practiceReports.append(report, Date.now());
      sendJson(res, report ? 200 : 400, { ok: report !== null });
      return;
    }

    // What a player wrote in the feedback box (src/ui/feedback_box.ts,
    // PRIVACY.md): their words and the shape of the match they wrote them
    // in, nothing that names anybody. No session, because the players
    // worth hearing from are the ones who never made an account. The
    // parse is strict and the body capped; the client never waits on the
    // answer.
    if (url === '/api/feedback') {
      if (req.method !== 'POST') {
        sendJson(res, 405, { error: 'use POST' });
        return;
      }
      const written = parseFeedback(await readJsonBody(req, 8192));
      if (written) {
        feedback.append(written, Date.now());
        console.log(`feedback: ${written.text.length} characters from the ${written.where}`);
      }
      sendJson(res, written ? 200 : 400, { ok: written !== null });
      return;
    }

    // The landing page's counters, and the one hole in the wall. It is
    // deliberately three integers: no name, no id, nothing that could be
    // walked to learn who plays here. /healthz already published the same
    // two live numbers to anyone who asked, so this adds no exposure, only
    // an endpoint that says out loud that it is public.
    if (url === '/api/public/stats') {
      sendJson(res, 200, {
        online: clients.size,
        matches: [...matches.values()].filter((e) => e.endedAt === null).length,
        accounts: registry.count,
      });
      return;
    }

    // The landing's one request (server/landing_page.ts, ADR 0033): it
    // hands a visitor with no account its Guest, the cookie set again, and
    // answers the ladder of every human (ADR 0027), names and numbers, the
    // own panel and the week. No ids. A POST, since it may issue a Guest;
    // a signed-in account reads its own and is handed no Guest. Another
    // site's page is answered nothing (server/cookies.ts crossSiteRequest).
    // An invite code comes in the body, never the address (ADR 0036), and
    // is answered behind the connection's budget of wrong codes; it is
    // never logged.
    if (url === '/api/public/landing') {
      if (req.method !== 'POST') {
        sendJson(res, 405, { error: 'use POST' });
        return;
      }
      if (crossSiteRequest(req.headers['sec-fetch-site'])) {
        sendJson(res, 403, { error: 'cross-site' });
        return;
      }
      const now = Date.now();
      const body = await readJsonBody(req);
      const account = accountForRequest(req, now);
      let own: LandingOwnInput;
      if (account) {
        own = {
          key: account.id,
          name: account.name,
          named: true,
          account: true,
          best: account.royaleBest ?? 0,
          since: account.createdAt,
        };
      } else {
        const guest = handGuest(req, res, now);
        own = {
          key: guest.id,
          name: guest.name,
          named: guest.named,
          account: false,
          best: guest.best,
          since: guest.createdAt,
        };
      }
      const key = budgetKey(clientAddress(req.headers, req.socket.remoteAddress, EDGE));
      const invite = landingInvite(
        body?.join,
        guardedLookup(codeGuard, matchmaker, key, own.key, now),
      );
      sendJson(res, 200, buildLandingPage({ entries: pointsEntries(), own, now, invite }));
      return;
    }

    // The ladder of every human (server/points_ladder.ts, ADR 0027): its
    // top, names and numbers, and the reader's own place when the request
    // carries an account or a Guest. What the end screen, the pause menu
    // and the home's ladder read.
    if (url === '/api/community') {
      if (
        req.method !== 'POST' ||
        crossSiteRequest(req.headers['sec-fetch-site']) ||
        !req.headers['content-type']?.startsWith('application/json')
      ) {
        sendJson(res, 403, { error: 'Request refused.' });
        return;
      }
      const body = await readJsonBody(req);
      const now = Date.now();
      const reader = pointsReader(req, now);
      if (!reader || !body) {
        sendJson(res, 401, { error: 'Session unavailable.' });
        return;
      }
      const key = budgetKey(clientAddress(req.headers, req.socket.remoteAddress, EDGE));
      try {
        sendJson(res, 200, community.handle(reader.key, body, now, key));
      } catch (err) {
        if (!(err instanceof SocialError)) throw err;
        sendJson(res, 409, { error: err.message });
      }
      return;
    }
    // The Commons: read with the cursor of what the page holds, answered with
    // nothing while that still holds; written as the account or the Guest the
    // browser carries. Every rule is server/commons.ts's.
    if (url === COMMONS_ROUTE) {
      const now = Date.now();
      const me = pointsReader(req, now)?.key ?? 0;
      if (req.method === 'GET') {
        const view = commons.read(
          me,
          new URL(req.url ?? '', ORIGIN).searchParams.get('since'),
          now,
        );
        if (view) sendJson(res, 200, view);
        else res.writeHead(204, { 'cache-control': 'no-store' }).end();
        return;
      }
      if (
        req.method !== 'POST' ||
        crossSiteRequest(req.headers['sec-fetch-site']) ||
        !req.headers['content-type']?.startsWith('application/json')
      ) {
        sendJson(res, 403, { error: 'Request refused.' });
        return;
      }
      const body = await readJsonBody(req);
      const place = budgetKey(clientAddress(req.headers, req.socket.remoteAddress, EDGE));
      try {
        if (body?.do === 'say') commons.say(me, body.text, place, now);
        else if (body?.do === 'call') commons.call(me, body.place, place, now);
        else if (body?.do === 'answer') commons.answer(me, body.id, place, now);
        else if (body?.do === 'report') commons.report(me, body.id, place, now);
        else throw new CommonsError('Request refused.');
        sendJson(res, 200, commons.read(me, null, now));
      } catch (err) {
        if (!(err instanceof CommonsError)) throw err;
        sendJson(res, 409, { error: err.message, ...(err.until ? { until: err.until } : {}) });
      }
      return;
    }
    if (url === '/api/public/ladder') {
      sendJson(res, 200, buildPointsLadder(pointsEntries(), pointsReader(req, Date.now())));
      return;
    }

    // The build this server runs, as a replay reads it: a page opened
    // before a deploy compares itself to it before blaming a record
    // (server/build_info.ts). Two numbers about the software, nothing
    // about anyone.
    if (url === '/api/public/build') {
      sendJson(res, 200, buildInfo(starOrchard(), BUILD_ID));
      return;
    }

    // Followed from a mail client, so it must be a plain GET and must end
    // somewhere a person can read. Success and failure both land on the
    // site; the query says which, and the page explains it.
    if (url === '/api/email/confirm') {
      const token = new URLSearchParams((req.url ?? '').split('?')[1] ?? '').get('token') ?? '';
      const now = Date.now();
      const redeemed = tokens.redeem(token, 'confirm', now);
      // The token carries the address it was issued for: an old link must
      // not confirm an address the account moved to since.
      const ok = redeemed ? registry.confirmEmail(redeemed.accountId, redeemed.email, now) : false;
      res.writeHead(302, { location: `${ORIGIN}/?confirmed=${ok ? '1' : '0'}` });
      res.end();
      return;
    }

    // --- entering through Discord (ADR 0009) ---
    // One departure for signing up and signing back in alike: the
    // callback decides which this was by whether the Discord account that
    // comes back already has an account here. Reachable without a session
    // on purpose, since the whole point is that there is nothing to sign
    // in with yet.
    if (url === '/api/discord/start') {
      if (!DISCORD) {
        res.writeHead(302, { location: `${ORIGIN}/?discord=off`, 'cache-control': 'no-store' });
        res.end();
        return;
      }
      const state = discordFlows.start(Date.now());
      res.writeHead(302, {
        location: authorizeUrl(DISCORD, state),
        'cache-control': 'no-store',
      });
      res.end();
      return;
    }

    // Where Discord sends the browser back. Like the confirmation link it
    // is a plain GET that has to end somewhere a person can read, so every
    // outcome lands on the site and the query says which one.
    if (url === CALLBACK_PATH) {
      const q = new URLSearchParams((req.url ?? '').split('?')[1] ?? '');
      const now = Date.now();
      const land = (outcome: string): void => {
        res.writeHead(302, {
          location: `${ORIGIN}/?discord=${outcome}`,
          'cache-control': 'no-store',
        });
        res.end();
      };
      // The state is the whole defence: unknown, expired and forged are
      // one case, and it is spent whether or not the rest works out.
      const flow = discordFlows.take(q.get('state') ?? '', now);
      const code = q.get('code') ?? '';
      // No code means the player said no on the consent screen, which is
      // an answer and not a failure, but there is nothing to do with it
      // either way.
      if (!discord || !flow || code.length === 0 || code.length > 512) {
        land('failed');
        return;
      }
      const arrival = await discord.exchange(code);
      if (!arrival) {
        land('failed');
        return;
      }
      const { identity, joinedGuild } = arrival;
      // This Discord already has its account here, so this is a sign-in.
      // Relinking refreshes the name Discord showed, and the session that
      // opens is the same one a password would have opened.
      const held = registry.findByDiscordId(identity.id);
      if (held) {
        registry.linkDiscord(held.id, identity, now);
        registry.touch(held.id, now);
        openSession(res, req, held);
        land('signedin');
        return;
      }
      // Nobody yet: this is the signup, and nothing was typed. The name
      // is derived from the Discord name; the account has no password and
      // no email until its owner adds them. The Guest this browser played
      // as comes along, points and all, as at the form (ADR 0027).
      const guest = guestForRequest(req, now);
      const created = registry.registerWithDiscord(identity, now, guestClaim(guest));
      if (!created.ok) {
        // Only a race can land here: the same Discord finished two round
        // trips at once and the other one won.
        land('failed');
        return;
      }
      if (guest) {
        recordSocial(() => {
          community.claim(guest.id, created.value.id);
          commons.claim(guest.id, created.value.id);
        });
        guests.retire(guest.id);
        addCookie(res, clearCookie(GUEST_COOKIE, { secure: cookieSecure(req) }));
        matchmaker.renameMember(guest.id, created.value.id, now);
      }
      openSession(res, req, created.value);
      // 'joined' says the account was made AND the player is now in the
      // server, so the home offers the door rather than the invitation.
      land(joinedGuild ? 'joined' : 'created');
      return;
    }

    // Whether this server can offer the Discord door at all, for the
    // entry screen to decide to show the button. Says nothing about
    // anybody, which is why it needs no session.
    if (url === '/api/discord/status') {
      sendJson(res, 200, { configured: DISCORD !== null });
      return;
    }

    // Asking for a reset link. Always answers the same way, whatever it
    // finds: telling a caller that an address is on the server would make
    // this the account directory the wall exists to prevent.
    if (url === '/api/password/forgot') {
      if (req.method !== 'POST') {
        sendJson(res, 405, { error: 'use POST' });
        return;
      }
      const body = await readJsonBody(req);
      const email = typeof body?.email === 'string' ? body.email.trim() : '';
      const now = Date.now();
      const key = addressKey(clientAddress(req.headers, req.socket.remoteAddress, EDGE));
      const wait = resets.retryAfterMs(key, now);
      if (wait > 0) {
        res.setHeader('retry-after', String(Math.ceil(wait / 1000)));
        sendJson(res, 429, {
          error: `Too many requests. Try again in ${Math.ceil(wait / 1000)}s.`,
        });
        return;
      }
      resets.recordFailure(key, now);
      // Confirmed addresses only. A mistyped address at signup belongs to
      // a stranger who never asked for it, and resetting into their inbox
      // would hand them somebody else's account.
      const account = registry.findByConfirmedEmail(email);
      if (account?.email) {
        const token = tokens.issue('reset', account.id, account.email.address, now);
        void mailer
          .send(
            resetMail(
              account.email.address,
              account.name,
              resetUrl(ORIGIN, token.token),
              RESET_TTL_MS,
            ),
          )
          .then((sent) => {
            if (!sent) console.error(`reset mail not delivered for account ${account.id}`);
          });
      }
      sendJson(res, 200, { ok: true });
      return;
    }

    // Spending a reset link.
    if (url === '/api/password/reset') {
      if (req.method !== 'POST') {
        sendJson(res, 405, { error: 'use POST' });
        return;
      }
      const body = await readJsonBody(req);
      const token = typeof body?.token === 'string' ? body.token : '';
      const password = typeof body?.password === 'string' ? body.password : '';
      // Checked BEFORE the token is spent: a password that is too short is
      // the owner's typo, and it must not cost them the link as well.
      const passErr = validatePassword(password);
      if (passErr) {
        sendJson(res, 400, { error: passwordErrorMessage(passErr) });
        return;
      }
      const redeemed = tokens.redeem(token, 'reset', Date.now());
      if (!redeemed || !registry.setPassword(redeemed.accountId, password)) {
        sendJson(res, 400, { error: 'That link has expired or has already been used.' });
        return;
      }
      // A reset is what someone reaches for when they believe another
      // person has their password: every open session and every other
      // outstanding link goes with it.
      sessions.revokeAllFor(redeemed.accountId);
      tokens.revokeAllFor(redeemed.accountId);
      sendJson(res, 200, { ok: true });
      return;
    }

    if (url === '/api/logout') {
      // POST only, like every other route that changes something. A GET
      // here is reachable by a cross-site top-level navigation, which
      // SameSite=Lax deliberately still carries the cookie on: a link in
      // someone else's page could sign a player out mid-queue. Nuisance
      // rather than compromise, but the rest of the API already refuses
      // it and this route was the one exception.
      if (req.method !== 'POST') {
        sendJson(res, 405, { error: 'use POST' });
        return;
      }
      const id = parseCookies(req.headers.cookie).get(COOKIE_NAME);
      const everywhere =
        new URLSearchParams((req.url ?? '').split('?')[1] ?? '').get('all') === '1';
      if (id) {
        const session = sessions.resolve(id, Date.now());
        // Logging out everywhere is what a player reaches for after
        // playing on someone else's machine; it is why sessions are
        // stored at all (ADR 0006).
        if (everywhere && session) sessions.revokeAllFor(session.accountId);
        else sessions.revoke(id);
      }
      res.setHeader('set-cookie', clearCookie(COOKIE_NAME, { secure: cookieSecure(req) }));
      sendJson(res, 200, { ok: true });
      return;
    }

    // --- everything else under /api needs an account ---
    if (url.startsWith('/api/')) {
      const me = accountForRequest(req, Date.now());
      if (!me) {
        sendJson(res, 401, { error: 'This needs an account.' });
        return;
      }
      if (url === '/api/season' && req.method === 'GET') {
        sendJson(
          res,
          200,
          standings(matchLog, me.id, Date.now(), (id) => registry.findById(id)?.name),
        );
        return;
      }
      if (url === '/api/friends' && req.method === 'POST') {
        if (
          crossSiteRequest(req.headers['sec-fetch-site']) ||
          !req.headers['content-type']?.startsWith('application/json')
        ) {
          sendJson(res, 403, { error: 'Request refused.' });
          return;
        }
        const body = await readJsonBody(req);
        const now = Date.now();
        const other =
          typeof body?.name === 'string'
            ? registry.byCurrentName(foldName(body.name.trim()))
            : undefined;
        if (
          !body ||
          (other && community.blocked(me.id, other.id)) ||
          (body.action !== 'list' && !friends.update(me, body, now))
        ) {
          sendJson(res, 409, {
            error: 'Could not complete the request. Check the name or try again later.',
          });
          return;
        }
        sendJson(res, 200, friends.view(me, now, body.active === true));
        return;
      }
      if (url === '/api/me') {
        sendJson(res, 200, describeSelf(me));
        return;
      }
      // --- the shop (ADR 0018); the collection itself is public, above ---
      if (url === '/api/collection/recruit' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const championId = typeof body?.championId === 'string' ? body.championId : '';
        const out = registry.recruit(me.id, championId);
        if (!out.ok) {
          sendJson(res, 400, { error: RECRUIT_REFUSALS[out.error] });
          return;
        }
        sendJson(res, 200, {
          laurels: out.value,
          collection: registry.collection(me.id),
        });
        return;
      }
      // --- bots on the account (ADR 0013): the Academy's store ---
      if (url === '/api/bots') {
        sendJson(res, 200, listBots(botDeps, me.id));
        return;
      }
      if (url === '/api/bots/create' && req.method === 'POST') {
        const body = await readJsonBody(req);
        sendJson(res, 200, createBot(botDeps, me.id, body));
        return;
      }
      if (url === '/api/bots/save' && req.method === 'POST') {
        const body = await readJsonBody(req, PLAYBOOK_JSON_MAX + 4096);
        sendJson(res, 200, saveBot(botDeps, me.id, body));
        return;
      }
      if (url === '/api/bots/delete' && req.method === 'POST') {
        const body = await readJsonBody(req);
        sendJson(res, 200, deleteBot(botDeps, me.id, body?.id));
        return;
      }
      if (url === '/api/bots/deposit' && req.method === 'POST') {
        const body = await readJsonBody(req);
        sendJson(res, 200, setDeposited(botDeps, me.id, body?.id, body?.on));
        return;
      }
      if (url === '/api/bots/versions' && req.method === 'POST') {
        const body = await readJsonBody(req);
        sendJson(res, 200, listVersions(botDeps, me.id, body?.id));
        return;
      }
      if (url === '/api/bots/version' && req.method === 'POST') {
        const body = await readJsonBody(req);
        sendJson(res, 200, getVersion(botDeps, me.id, body?.id, body?.version));
        return;
      }
      // The Record (server/bot_records.ts): the Academy's sparring lands
      // here with its replay; the list and one entry come back from here.
      if (url === '/api/bots/record/add' && req.method === 'POST') {
        const body = await readJsonBody(req, RECORD_UPLOAD_MAX);
        const found = ownedBot(botDeps, me.id, body?.id);
        if (!found.ok) {
          sendJson(res, 200, found);
          return;
        }
        const parsed = parseUpload(body, Date.now());
        if (!parsed.ok) {
          sendJson(res, 200, { ok: false, error: `not a sparring result: ${parsed.error}` });
          return;
        }
        // The replay first, on a match id of its own, so the entry can
        // point at it; a save that fails leaves an entry without one.
        let replayId: number | null = null;
        try {
          const id = nextMatchId++;
          saveJsonAtomic(path.join(REPLAYS_DIR, `${id}.json`), parsed.value.record);
          replayId = id;
        } catch (err) {
          console.error('sparring replay save failed', err);
        }
        const { id } = addEntry(botStore, found.bot.id, me.id, { ...parsed.value.entry, replayId });
        pruneNumberedJson(REPLAYS_DIR, REPLAY_KEEP, heldReplayIds());
        const entry = getEntry(botStore, found.bot.id, id);
        sendJson(res, 200, {
          ok: true,
          row: entry ? rowOf(entry) : null,
          tally: talliesOf(listEntries(botStore, found.bot.id)),
        });
        return;
      }
      if (url === '/api/bots/record/list' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const found = ownedBot(botDeps, me.id, body?.id);
        sendJson(
          res,
          200,
          found.ok
            ? {
                ok: true,
                rows: listEntries(botStore, found.bot.id),
                tally: talliesOf(listEntries(botStore, found.bot.id)),
              }
            : found,
        );
        return;
      }
      if (url === '/api/bots/record/entry' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const found = ownedBot(botDeps, me.id, body?.id);
        if (!found.ok) {
          sendJson(res, 200, found);
          return;
        }
        const entryId = typeof body?.entryId === 'number' ? body.entryId : -1;
        const entry = getEntry(botStore, found.bot.id, entryId);
        sendJson(res, 200, entry ? { ok: true, entry } : { ok: false, error: 'no such entry' });
        return;
      }
      if (url === '/api/bots/briefing' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const found = ownedBot(botDeps, me.id, body?.id);
        sendJson(
          res,
          200,
          found.ok ? { ok: true, ...buildBriefing(nightCoachDeps, found.bot) } : found,
        );
        return;
      }
      if (url === '/api/bots/proposal' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const found = ownedBot(botDeps, me.id, body?.id);
        sendJson(
          res,
          200,
          found.ok
            ? answerProposal(nightCoachDeps, found.bot, body?.proposalId, body?.action)
            : found,
        );
        return;
      }
      if (url === '/api/bots/autoapply' && req.method === 'POST') {
        const body = await readJsonBody(req);
        sendJson(res, 200, setAutoApply(botDeps, me.id, body?.id, body?.on));
        return;
      }
      // The Arena as it stands for this account: on-demand matches left
      // today, the ranked pool's size, and the next round's time.
      if (url === '/api/bots/arena') {
        const now = Date.now();
        const cap = arenaDeps.playNowPerDay ?? ARENA_PLAY_NOW_PER_DAY;
        const used = botStore.arenaEventsSince(me.id, now - DAY_MS);
        const last = botStore.arenaLastRoundAt();
        const roundMs = arenaDeps.roundMs ?? ARENA_ROUND_MS;
        sendJson(res, 200, {
          ok: true,
          left: cap <= 0 ? null : Math.max(0, cap - used),
          cap,
          pool: botStore.listDeposited().length,
          nextRoundInMs: last === null ? 0 : Math.max(0, last + roundMs - now),
        });
        return;
      }
      if (url === '/api/bots/open' && req.method === 'POST') {
        const body = await readJsonBody(req);
        sendJson(res, 200, setOpenPlaybook(botDeps, me.id, body?.id, body?.on));
        return;
      }
      // A bot's page (server/bot_page.ts): what anyone signed in may read
      // of a bot, its playbook only when the owner opened it.
      if (url === '/api/bots/page' && req.method === 'POST') {
        const body = await readJsonBody(req);
        sendJson(res, 200, describeBotPage(botPageDeps, me.id, body?.id));
        return;
      }
      // The pool (CONTEXT.md: Ranked): every ranked bot on the server, for
      // the ladder's Arena tab, a page each; the ladder itself needs three
      // rated games, the pool none.
      if (url === '/api/bots/pool') {
        sendJson(res, 200, {
          ok: true,
          bots: botStore.listDeposited().map((b) => ({
            id: b.id,
            name: b.name,
            championId: b.championId,
            owner: registry.findById(b.accountId)?.name ?? null,
            mine: b.accountId === me.id,
            tally: botStore.ratedTally(b.id),
            arena: botStore.botRating(b.id, 'arena').rating,
          })),
        });
        return;
      }
      if (url === '/api/bots/challenge' && req.method === 'POST') {
        const body = await readJsonBody(req);
        sendJson(res, 200, await challenge(arenaDeps, me.id, body?.id, body?.target));
        return;
      }
      if (url === '/api/bots/playnow' && req.method === 'POST') {
        const body = await readJsonBody(req);
        sendJson(res, 200, await playNow(arenaDeps, me.id, body?.id));
        return;
      }
      if (url === '/api/bots/revert' && req.method === 'POST') {
        const body = await readJsonBody(req);
        sendJson(res, 200, revertBot(botDeps, me.id, body?.id, body?.version));
        return;
      }
      // The coach: streamed as NDJSON like the kit conversation, the
      // comment as the model writes it and each operation as it applies.
      // The conversation kept with the bot (server/bot_chats.ts): read on
      // opening the bot in the Academy, cleared on Start over.
      if (url === '/api/bots/chat' && req.method === 'POST') {
        const body = await readJsonBody(req);
        sendJson(res, 200, botChat(botDeps, me.id, body?.id));
        return;
      }
      if (url === '/api/bots/chat/clear' && req.method === 'POST') {
        const body = await readJsonBody(req);
        sendJson(res, 200, clearBotChat(botDeps, me.id, body?.id));
        return;
      }
      if (url === '/api/bots/suggest' && req.method === 'POST') {
        const body = await readJsonBody(req, PLAYBOOK_JSON_MAX + 160_000);
        const id = typeof body?.id === 'string' ? body.id : null;
        // A new message rides the thread kept with the bot; a whole thread
        // in the body (the older client) still answers, unkept.
        const text = typeof body?.text === 'string' ? body.text : null;
        if (!id || (text === null && !Array.isArray(body?.messages))) {
          sendJson(res, 400, { ok: false, error: 'malformed request' });
          return;
        }
        const stored = text !== null ? botStore.getChat(id) : [];
        const quota = checkQuota(quotaDeps, 'agent');
        if (!quota.ok) {
          sendJson(res, 200, quota);
          return;
        }
        res.writeHead(200, {
          'content-type': 'application/x-ndjson',
          'cache-control': 'no-store',
          'x-accel-buffering': 'no',
        });
        const outcome = await coachPlaybook(coachDeps, me.id, {
          id,
          messages:
            text !== null
              ? windowTurns(stored, text)
              : (body?.messages as { role: 'user' | 'assistant'; text: string }[]),
          ...(body?.playbook !== undefined ? { playbook: body.playbook } : {}),
          depth: body?.depth === 'deep' ? 'deep' : 'quick',
          onProgress: (p) => {
            res.write(`${JSON.stringify({ progress: p.kind, ...p })}\n`);
          },
        });
        if (outcome.ok) {
          spendQuota(quotaDeps, me.id, 'agent');
          if (text !== null) {
            botStore.setChat(
              id,
              appendExchange(
                stored,
                text,
                outcome.raw,
                outcome.refused.map((r) => r.error),
              ),
              Date.now(),
            );
          }
        }
        res.end(`${JSON.stringify(outcome)}\n`);
        return;
      }
      // --- the Forge (ADR 0010, ADR 0011): drafts, ledger, finalize ---
      if (url === '/api/forge/drafts') {
        const out = listDrafts(forgeDeps, me.id);
        // Each row carries its current splash, and once its model is
        // built (sealed or not: the build lands assets on a draft too)
        // its model and sheet (relative asset paths), so the draft rail,
        // the Forge-queue select, and the workshop can reach the files.
        sendJson(
          res,
          200,
          out.ok
            ? {
                ...out,
                drafts: out.drafts.map((d) => {
                  const assets = forgeStore.forgedAssets(d.id) as Record<string, unknown> | null;
                  const pointers = modelPointers(assets);
                  const a = assets as {
                    sheet?: string;
                    family?: string;
                    weapon?: string;
                    rigged?: string;
                  } | null;
                  return {
                    ...d,
                    // A sealed champion from before a rule tightening may no
                    // longer validate: the rail says so, the owner reforges.
                    valid: validateForged(d.def).ok,
                    splash: splashOf(forgeStore, d),
                    model: pointers.model,
                    // Whether the model carries a skeleton: every build
                    // leaves one, a model built before the build rigged
                    // does not, and its first bake will pay for the rig.
                    rigged: typeof a?.rigged === 'string',
                    sheet: a?.sheet ?? null,
                    family: a?.family ?? null,
                    weapon: a?.weapon ?? null,
                    clips: pointers.clips,
                    clipFiles: pointers.clipFiles,
                    display: assets ? displayOf(forgeStore, d.id) : null,
                    // The chosen spell icons, for the HUD of a test drive.
                    icons: iconsOf(forgeStore, d.id),
                    // The editor's conversations, so a reload finds them.
                    chats: chatsOf(forgeStore, d.id),
                  };
                }),
              }
            : out,
        );
        return;
      }
      if (url === '/api/forge/draft' && req.method === 'POST') {
        const body = await readJsonBody(req, DRAFT_JSON_MAX + 1024);
        if (!body || typeof body.def !== 'object' || body.def === null) {
          sendJson(res, 400, { ok: false, error: 'malformed request' });
          return;
        }
        sendJson(res, 200, saveDraft(forgeDeps, me.id, me.name, body.def as ForgedChampionDef));
        return;
      }
      // A conversation saved with its draft: the whole thread and the
      // latest proposal, owner-only. Wide cap: assistant turns hold raw
      // model answers.
      if (url === '/api/forge/chat' && req.method === 'POST') {
        const body = await readJsonBody(req, CHAT_JSON_MAX);
        const id = typeof body?.id === 'string' ? body.id : null;
        if (!id) {
          sendJson(res, 400, { ok: false, error: 'malformed request' });
          return;
        }
        sendJson(
          res,
          200,
          saveChat({ store: forgeStore }, me.id, {
            id,
            kind: body?.kind,
            turns: body?.turns,
            proposal: body?.proposal,
          }),
        );
        return;
      }
      if (url === '/api/forge/draft/delete' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const id = typeof body?.id === 'string' ? body.id : null;
        const outcome = id
          ? deleteDraft(forgeDeps, me.id, id)
          : { ok: false as const, error: 'malformed request' };
        // A deleted draft takes its art candidates and their files along.
        if (outcome.ok && id) deleteArtFor(artDeps, id);
        sendJson(res, 200, outcome);
        return;
      }
      if (url === '/api/forge/build' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const id = typeof body?.id === 'string' ? body.id : null;
        if (!id) {
          sendJson(res, 400, { ok: false, error: 'malformed request' });
          return;
        }
        // The daily generation quota (phase 8) is checked first and spent
        // only when the chain actually starts: a refused build (invalid
        // kit, no credits) never burns a day's allowance.
        const quota = checkQuota(quotaDeps, 'generation');
        if (!quota.ok) {
          sendJson(res, 200, quota);
          return;
        }
        // `force` skips the reference check alone (the creator looked at
        // their own picture and disagrees); every other gate stands.
        const outcome = buildModel(forgeDeps, me.id, id, body?.force === true);
        if (outcome.ok) spendQuota(quotaDeps, me.id, 'generation');
        // `done` is the async job's settling; the wire answer is the id.
        sendJson(res, 200, outcome.ok ? { ok: true, jobId: outcome.jobId } : outcome);
        return;
      }
      if (url === '/api/forge/animate' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const id = typeof body?.id === 'string' ? body.id : null;
        if (!id) {
          sendJson(res, 400, { ok: false, error: 'malformed request' });
          return;
        }
        // Its own daily meter, not the build's: a bake retargets a rig
        // the Creation already paid for, and a kit with per-spell clips
        // needs more bakes than a day's builds. Spent only when it starts.
        const quota = checkQuota(quotaDeps, 'animate');
        if (!quota.ok) {
          sendJson(res, 200, quota);
          return;
        }
        // The style prefill plus the player's per-role picks (validated
        // against the provider catalog in animateChampion).
        const family = typeof body?.family === 'string' ? body.family : undefined;
        const outcome = animateChampion(forgeDeps, me.id, id, family, body?.clips);
        if (outcome.ok) spendQuota(quotaDeps, me.id, 'animate');
        sendJson(res, 200, outcome.ok ? { ok: true, jobId: outcome.jobId } : outcome);
        return;
      }
      if (url === '/api/forge/animations') {
        // The pickable animation catalog, per clip role, plus each
        // style's suggested set: what the editor's five selects render.
        const provider = forgeDeps.generation?.provider;
        sendJson(
          res,
          200,
          provider
            ? {
                ok: true,
                // The provider's presets plus the house library, the
                // same merged catalog the bake validates against.
                roles: catalogRoles(provider),
                defaults: Object.fromEntries(
                  WEAPON_FAMILIES.map((f) => [f, provider.clipDefaults(f)]),
                ),
              }
            : { ok: false, error: 'generation is not configured on this server yet' },
        );
        return;
      }
      if (url === '/api/forge/weapon' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const id = typeof body?.id === 'string' ? body.id : null;
        if (!id) {
          sendJson(res, 400, { ok: false, error: 'malformed request' });
          return;
        }
        // Rides the same daily generation meter as the build (it is a 3D
        // build), spent only when the chain actually starts.
        const quota = checkQuota(quotaDeps, 'generation');
        if (!quota.ok) {
          sendJson(res, 200, quota);
          return;
        }
        const outcome = forgeWeapon(forgeDeps, me.id, id);
        if (outcome.ok) spendQuota(quotaDeps, me.id, 'generation');
        sendJson(res, 200, outcome.ok ? { ok: true, jobId: outcome.jobId } : outcome);
        return;
      }
      if (url === '/api/forge/job') {
        const q = new URLSearchParams((req.url ?? '').split('?')[1] ?? '');
        const jobId = Number(q.get('id'));
        sendJson(
          res,
          200,
          Number.isInteger(jobId)
            ? finalizeStatus(forgeDeps, me.id, jobId)
            : { ok: false, error: 'malformed request' },
        );
        return;
      }
      // --- 2D art candidates (plan-forge phase 4): splash and icons ---
      if (url === '/api/forge/art') {
        const q = new URLSearchParams((req.url ?? '').split('?')[1] ?? '');
        const id = q.get('id');
        sendJson(
          res,
          200,
          id ? listArt(artDeps, me.id, id) : { ok: false, error: 'malformed request' },
        );
        return;
      }
      if (url === '/api/forge/art/generate' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const id = typeof body?.id === 'string' ? body.id : null;
        const kind = typeof body?.kind === 'string' ? body.kind : '';
        const line = typeof body?.line === 'string' ? body.line : '';
        // fromCid iterates on an existing candidate (its image rides the
        // generation); absent means a fresh start.
        const fromCid = Number.isInteger(body?.fromCid) ? (body?.fromCid as number) : undefined;
        if (!id) {
          sendJson(res, 400, { ok: false, error: 'malformed request' });
          return;
        }
        // Awaited on purpose: one 2D image is seconds, not the minutes of
        // a finalize chain, so the candidate answers on the same request.
        sendJson(
          res,
          200,
          await generateArt(artDeps, me.id, {
            id,
            kind,
            line,
            ...(fromCid !== undefined ? { fromCid } : {}),
          }),
        );
        return;
      }
      if (url === '/api/forge/art/pick' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const id = typeof body?.id === 'string' ? body.id : null;
        const cid = Number(body?.cid);
        sendJson(
          res,
          200,
          id && Number.isInteger(cid)
            ? chooseArt(artDeps, me.id, { id, cid })
            : { ok: false, error: 'malformed request' },
        );
        return;
      }
      // The workshop's display tuning (height, facing, weapon grip):
      // owner-only, finalized-only, clamped by the shared sanitizer.
      if (url === '/api/forge/display' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const id = typeof body?.id === 'string' ? body.id : null;
        sendJson(
          res,
          200,
          id
            ? setForgedDisplay({ store: forgeStore }, me.id, id, body?.display)
            : { ok: false, error: 'malformed request' },
        );
        return;
      }
      // The explicit seal and unseal (playtest: a lock must be its own
      // click, never a side effect of animating). Owner-only, free.
      if ((url === '/api/forge/seal' || url === '/api/forge/unseal') && req.method === 'POST') {
        const body = await readJsonBody(req);
        const id = typeof body?.id === 'string' ? body.id : null;
        const act = url === '/api/forge/seal' ? sealChampion : unsealChampion;
        sendJson(
          res,
          200,
          id ? act({ store: forgeStore }, me.id, id) : { ok: false, error: 'malformed request' },
        );
        return;
      }
      // The kit conversation: owner-only, drafts only, metered on the
      // agent quota, one unit per player message, spent only when a
      // proposal lands. The body carries the whole thread plus the
      // unsaved form state, hence the wide cap.
      // The stat conversation (Tuning tab) rides the same wire and meter,
      // the look conversation (the spell looks on the Spells tab) too,
      // and so does the brief, the Design tab's first panel, whose
      // answers are whole champions rather than one part of one.
      if (
        (url === '/api/forge/brief' ||
          url === '/api/forge/suggest' ||
          url === '/api/forge/suggest-stats' ||
          url === '/api/forge/suggest-look') &&
        req.method === 'POST'
      ) {
        const body = await readJsonBody(req, DRAFT_JSON_MAX + 160_000);
        const id = typeof body?.id === 'string' ? body.id : null;
        if (!id || !Array.isArray(body?.messages)) {
          sendJson(res, 400, { ok: false, error: 'malformed request' });
          return;
        }
        const quota = checkQuota(quotaDeps, 'agent');
        if (!quota.ok) {
          sendJson(res, 200, quota);
          return;
        }
        // Streamed as NDJSON: progress lines while the model writes (its
        // words as they come, the stages between calls), the outcome as
        // the last line, so the conversation reads like a chat instead
        // of a silent wait.
        res.writeHead(200, {
          'content-type': 'application/x-ndjson',
          'cache-control': 'no-store',
          'x-accel-buffering': 'no',
        });
        const ask =
          url === '/api/forge/brief'
            ? briefChampion
            : url === '/api/forge/suggest'
              ? suggestKit
              : url === '/api/forge/suggest-stats'
                ? suggestStats
                : suggestLook;
        const outcome = await ask(suggestDeps, me.id, {
          id,
          messages: body.messages as { role: 'user' | 'assistant'; text: string }[],
          ...(body.def !== undefined ? { def: body.def } : {}),
          onProgress: (p) => {
            res.write(`${JSON.stringify({ progress: p.kind, text: p.text })}\n`);
          },
        });
        if (outcome.ok) spendQuota(quotaDeps, me.id, 'agent');
        res.end(`${JSON.stringify(outcome)}\n`);
        return;
      }
      // Reforge, first slice: a sealed champion's basic-attack reach.
      // Owner-only; the patched def must clear the full validation gate
      // (bounds and power budget) before it is stored.
      if (url === '/api/forge/reach' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const id = typeof body?.id === 'string' ? body.id : null;
        sendJson(
          res,
          200,
          id
            ? setForgedAttackRange({ store: forgeStore }, me.id, id, body?.attackRange)
            : { ok: false, error: 'malformed request' },
        );
        return;
      }
      // Generated files (splash art, model sheets, models) for logged-in
      // clients. Paths are relative to ASSETS_DIR and produced by this
      // server alone; the join is still guarded against traversal.
      const assetUrl = /^\/api\/forge\/asset\/(.+)$/.exec(url);
      if (assetUrl) {
        const rel = decodeURIComponent(assetUrl[1] ?? '');
        const filePath = path.join(ASSETS_DIR, rel);
        if (!filePath.startsWith(ASSETS_DIR + path.sep) || rel.includes('..')) {
          sendJson(res, 403, { error: 'no' });
          return;
        }
        try {
          const body = await readFile(filePath);
          res.writeHead(200, {
            'content-type': MIME[path.extname(filePath)] ?? 'application/octet-stream',
            // Candidate files are content-stable (one file per generation);
            // the finalize outputs only change on a future Reforge.
            'cache-control': 'private, max-age=3600',
          });
          res.end(body);
        } catch {
          sendJson(res, 404, { error: 'no such asset' });
        }
        return;
      }
      // --- the gallery (plan-forge phase 7): browse, likes, reports ---
      if (url === '/api/gallery') {
        const q = new URLSearchParams((req.url ?? '').split('?')[1] ?? '');
        sendJson(
          res,
          200,
          listGallery(galleryDeps, me.id, {
            sort: q.get('sort') === 'popular' ? 'popular' : 'recent',
            q: q.get('q') ?? '',
            playable: q.get('playable') === '1',
          }),
        );
        return;
      }
      if (url === '/api/gallery/like' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const id = typeof body?.id === 'string' ? body.id : null;
        sendJson(
          res,
          200,
          id
            ? toggleLike(galleryDeps, me.id, id, body?.on === true)
            : { ok: false, error: 'malformed request' },
        );
        return;
      }
      if (url === '/api/gallery/report' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const id = typeof body?.id === 'string' ? body.id : null;
        const reason = typeof body?.reason === 'string' ? body.reason : '';
        sendJson(
          res,
          200,
          id
            ? reportForged(galleryDeps, me.id, id, reason)
            : { ok: false, error: 'malformed request' },
        );
        return;
      }
      if (url === '/api/gallery/visibility' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const id = typeof body?.id === 'string' ? body.id : null;
        sendJson(
          res,
          200,
          id
            ? setVisibility(galleryDeps, me.id, id, {
                ...(typeof body?.listed === 'boolean' ? { listed: body.listed } : {}),
                ...(typeof body?.shared === 'boolean' ? { shared: body.shared } : {}),
              })
            : { ok: false, error: 'malformed request' },
        );
        return;
      }
      // Fixing a typo at signup, moving mailbox, or adding an address to
      // an account old enough not to have one.
      if (url === '/api/email') {
        if (req.method !== 'POST') {
          sendJson(res, 405, { error: 'use POST' });
          return;
        }
        const body = await readJsonBody(req);
        const email = typeof body?.email === 'string' ? body.email.trim() : '';
        const result = registry.setEmail(me.id, email, Date.now());
        if (!result.ok) {
          sendJson(res, 409, {
            error:
              result.error === 'email_taken'
                ? 'An account already uses that email address.'
                : emailErrorMessage('shape'),
          });
          return;
        }
        sendJson(res, 200, selfAccount(result.value));
        void sendConfirmation(result.value);
        return;
      }
      // The link never arrived, or it sat too long. Rate limited on the
      // same budget as a reset request, and for the same reason: it is a
      // button that makes this server send mail.
      if (url === '/api/email/resend') {
        if (req.method !== 'POST') {
          sendJson(res, 405, { error: 'use POST' });
          return;
        }
        const now = Date.now();
        const key = addressKey(clientAddress(req.headers, req.socket.remoteAddress, EDGE));
        const wait = resets.retryAfterMs(key, now);
        if (wait > 0) {
          res.setHeader('retry-after', String(Math.ceil(wait / 1000)));
          sendJson(res, 429, {
            error: `Too many requests. Try again in ${Math.ceil(wait / 1000)}s.`,
          });
          return;
        }
        resets.recordFailure(key, now);
        sendJson(res, 200, { ok: true });
        void sendConfirmation(me);
        return;
      }
      // The ladder page (server/ladder_page.ts): one way, the placed accounts
      // with their rated play, the reader's own place, the accounts placing.
      if (url === '/api/ladder/page') {
        const way = wayParam(req.url);
        if (way === null) {
          sendJson(res, 400, { error: 'unknown way' });
          return;
        }
        const page = buildLadderPage(way, ladderSeeds(way), wayStatsFor(way), me.id, {
          // No bot chips on a bot way any more: the row is the bot (ADR 0016).
          ...(way === 'forge'
            ? {
                forged: (championId: string) => {
                  const row = forgeStore.getForged(championId);
                  return row ? { name: row.def.name, splash: splashOf(forgeStore, row) } : null;
                },
              }
            : {}),
        });
        sendJson(res, 200, page);
        return;
      }
      // The account's place on every way, for the home card.
      if (url === '/api/ladder/mine') {
        const out: Record<string, unknown> = {};
        for (const way of WAYS) out[way] = placeOf(ladderSeeds(way), me.id);
        sendJson(res, 200, out);
        return;
      }
      // The home's panels (server/home_page.ts): the top of the ladder,
      // the top bots, the latest forged champions, the reader's own numbers.
      if (url === '/api/home') {
        sendJson(
          res,
          200,
          buildHomePage(
            {
              seeds: ladderSeeds,
              stats: wayStatsFor,
              forged: forgeStore.listFinalized(),
              career: buildProfile(matchLog, me.id),
              myBots: botStore.listByAccount(me.id),
              line: { points: me.points ?? 0, best: me.royaleBest ?? 0 },
            },
            me.id,
            { splash: (row) => splashOf(forgeStore, row) },
          ),
        );
        return;
      }
      if (url === '/api/ladder') {
        // way=bot and way=arena are the bot ladders (ADR 0013); no way is
        // the hand ladder, unchanged.
        const way = new URLSearchParams((req.url ?? '').split('?')[1] ?? '').get('way');
        if (way === 'bot' || way === 'arena') {
          sendJson(
            res,
            200,
            buildBotLadder(
              botStore.listBotRatings(way === 'bot' ? 'live' : 'arena'),
              // The row is the bot; it needs a living bot and a living owner.
              (botId, aid) =>
                registry.findById(aid) ? (botStore.getBot(botId)?.name ?? null) : null,
            ),
          );
          return;
        }
        sendJson(res, 200, buildLadder(registry.all()));
        return;
      }
      if (url === '/api/live') {
        // Running matches open to spectators: never abandoned, not ended.
        const live = [...matches.entries()]
          .filter(([, e]) => e.endedAt === null && e.abandonedAt === null)
          .map(([id, e]) => ({
            id,
            durationS: Math.round(e.match.sim.time),
            spectators: e.match.spectators.size,
            players: [...e.match.players.values()].map((p) => ({ name: p.name, team: p.team })),
          }));
        sendJson(res, 200, live);
        return;
      }
      const replayUrl = /^\/api\/replay\/(\d{1,9})$/.exec(url);
      if (replayUrl) {
        try {
          const body = await readFile(path.join(REPLAYS_DIR, `${replayUrl[1]}.json`));
          res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
          res.end(body);
        } catch {
          sendJson(res, 404, { error: 'replay not found' });
        }
        return;
      }
      const accountUrl = /^\/api\/account\/(\d{1,9})$/.exec(url);
      if (accountUrl) {
        const a = registry.findById(Number(accountUrl[1]));
        if (!a) {
          sendJson(res, 404, { error: 'unknown account' });
          return;
        }
        sendJson(res, 200, describeAccount(a));
        return;
      }
      sendJson(res, 404, { error: 'unknown endpoint' });
      return;
    }
    if (url === '/healthz') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: true,
          clients: clients.size,
          matches: matches.size,
          royale: royale.matches.size,
          thornfray: thornfray.entries.size,
          lobbies: matchmaker.lobbyCount,
          uptimeS: Math.round(process.uptime()),
          // How the world loop kept up over its last window (server/tick_meter.ts).
          tick: meter.last(),
        }),
      );
      return;
    }
    let filePath = path.join(DIST, url === '/' ? 'index.html' : url);
    if (filePath !== DIST && !filePath.startsWith(DIST + path.sep)) {
      res.writeHead(403).end();
      return;
    }
    try {
      const s = await stat(filePath);
      if (s.isDirectory()) filePath = path.join(filePath, 'index.html');
    } catch {
      filePath = path.join(DIST, 'index.html');
    }
    // The entry document goes out with the audience counter's tag on it
    // when this deployment has a site to report to (server/stats_tag.ts),
    // and with this browser's visit id (server/visit_cookie.ts), which is
    // what tells a browser coming back from one arriving for the first
    // time. Every other file goes out as built.
    const isEntry = filePath === path.join(DIST, 'index.html');
    let visitId: string | null = null;
    if (isEntry && STATS_ON) {
      const visit = nextVisit(
        parseCookies(req.headers.cookie).get(VISIT_COOKIE),
        visitChoice(`?${(req.url ?? '').split('?')[1] ?? ''}`),
        () => randomBytes(16).toString('hex'),
      );
      visitId = visitIdOf(visit);
      if (visit.kind === 'set') {
        addCookie(
          res,
          serializeCookie(VISIT_COOKIE, visit.value, {
            maxAgeS: VISIT_MAX_AGE_S,
            secure: cookieSecure(req),
          }),
        );
      }
    }
    // The cache rule, the validator and the gzip twin are chosen by
    // server/static_files.ts: the entry document is always revalidated,
    // Vite's fingerprinted /assets/ and any address stamped with its
    // file's content stamp or this build are kept for good, and a big
    // model goes out precompressed to a browser that takes gzip.
    const request: StaticRequest = {
      pathname: url,
      search: (req.url ?? '').slice(url.length),
      acceptEncoding: req.headers['accept-encoding'],
      ifNoneMatch: req.headers['if-none-match'],
      // The file validator is weak, so it cannot satisfy If-Range.
      range: req.method === 'GET' && !req.headers['if-range'] ? req.headers.range : undefined,
    };
    const contentType = MIME[path.extname(filePath)] ?? 'application/octet-stream';
    if (isEntry) {
      const body = Buffer.from(
        withVisitTag(
          withStatsTag(
            withBuildTag(await readFile(filePath, 'utf8'), BUILD_ID),
            STATS_ON ? STATS_WEBSITE_ID : '',
          ),
          visitId,
        ),
      );
      const entry = { entry: true, size: body.length, mtimeMs: 0, gzip: null };
      const plan = planStatic(request, entry, BUILD_ID, contentType);
      res.writeHead(plan.status, plan.headers);
      res.end(body);
      return;
    }
    const plan = planStatic(
      request,
      await statStaticFile(filePath),
      BUILD_ID,
      contentType,
      FILE_STAMPS,
    );
    res.writeHead(plan.status, plan.headers);
    if (plan.status === 304 || plan.status === 416 || req.method === 'HEAD') {
      res.end();
      return;
    }
    // Streamed, and past the headers a failed read can only cut the reply.
    pipeline(
      createReadStream(plan.gzip ? `${filePath}.gz` : filePath, plan.range),
      res,
      () => undefined,
    );
  } catch (err) {
    const url = (req.url ?? '/').split('?')[0]!;
    const reply = failureReply(url, err);
    if (reply.log) console.error(`request failed: ${req.method} ${url}`, err);
    // Past the headers a reply can only be cut.
    if (res.headersSent) {
      res.destroy();
      return;
    }
    res.writeHead(reply.status, reply.headers);
    res.end(reply.body);
  }
});

// --- WebSocket ---

const wss = new WebSocketServer({
  server,
  path: '/ws',
  maxPayload: 16 * 1024,
  // The snapshots go deflated to a browser that offers it.
  perMessageDeflate: STREAM_DEFLATE,
  // A seat is handed out on the upgrade, so both gates live here: a page
  // we never served does not get one (a client with no Origin header, a
  // headless bot, does), and neither does a visitor with no live session.
  // Refusing here rather than after the socket opens means nothing below
  // has to carry an "unauthenticated client" state.
  verifyClient: ({ req }, done) => {
    if (!originAllowed(req.headers, EDGE)) {
      console.warn(`refused upgrade from origin ${String(req.headers.origin)}`);
      done(false, 403, 'forbidden origin');
      return;
    }
    const cookies = parseCookies(req.headers.cookie);
    const cookieId = cookies.get(COOKIE_NAME);
    const session = cookieId ? sessions.resolve(cookieId, Date.now()) : undefined;
    const guestToken = cookies.get(GUEST_COOKIE);
    const guest = guestToken ? guests.resolve(guestToken, Date.now()) : undefined;
    if ((!session || !registry.findById(session.accountId)) && !guest) {
      done(false, 401, 'this needs an account');
      return;
    }
    done(true);
  },
});

// Sockets per player address, so one machine cannot farm connections.
const connections = new ConnectionLimiter();

wss.on('connection', (ws, req) => {
  const ip = clientAddress(req.headers, req.socket.remoteAddress, EDGE);
  if (!connections.acquire(ip)) {
    ws.close(1013, 'too many connections');
    return;
  }
  // verifyClient already refused anything without a live session, so this
  // can only fail if the session died in the microseconds since. Treat it
  // as a refusal rather than trusting a half-identified socket.
  const now = Date.now();
  const cookies = parseCookies(req.headers.cookie);
  const cookieId = cookies.get(COOKIE_NAME) ?? '';
  const session = sessions.resolve(cookieId, now);
  const account = session ? registry.findById(session.accountId) : undefined;
  // The account wins when a browser holds both cookies: a Guest who made
  // an account plays as the account from then on.
  const guest = account ? undefined : guests.resolve(cookies.get(GUEST_COOKIE) ?? '', now);
  const who = account
    ? { accountId: account.id, name: account.name, sessionId: session?.id ?? '', guest: false }
    : guest
      ? { accountId: guest.id, name: guest.name, sessionId: '', guest: true }
      : null;
  if (!who) {
    connections.release(ip);
    ws.close(4401, 'this needs an account');
    return;
  }
  if (account) {
    sessions.touch(cookieId, now);
    registry.touch(account.id, now);
  }

  // Opening your own link cannot displace the host. A guest with a held
  // seat retains the normal rejoin path. Hosting never starts a match.
  const hosting = ws.protocol === SOLO_HOST_PROTOCOL;
  if (
    (hosting || ws.protocol === SOLO_INVITE_PROTOCOL) &&
    (holdsClassic(who.accountId) ||
      (hosting && royale.reserved(who.accountId)) ||
      Array.from(clients.values()).some((c) => c.accountId === who.accountId))
  ) {
    connections.release(ip);
    ws.close(SOLO_INVITE_BUSY);
    return;
  }
  // An old home screen may point to a seat already reclaimed elsewhere.
  // Reject that click before the usual one-socket takeover can evict it.
  let resumeOnly = ws.protocol === SOLO_RESUME_PROTOCOL;
  if (
    resumeOnly &&
    (holdsClassic(who.accountId) ||
      !royale.soloResume(who.accountId) ||
      Array.from(clients.values()).some((c) => c.accountId === who.accountId))
  ) {
    connections.release(ip);
    ws.close(SOLO_RESUME_GONE);
    return;
  }

  // One game socket per account: a second connection takes the seat and
  // the first is closed. Two sockets on one account could otherwise queue
  // into both sides of the same match, which would make its Elo
  // self-referential. The upside is the reason to prefer it to a refusal:
  // when a laptop dies mid-match, the phone takes the seat back.
  // The closed socket leaves the queues, lobbies and select at once, as its
  // close handler would: that handler only runs once the old tab answers
  // the close (or a dead one times out), and meanwhile a Start from the new
  // tab would seat the account twice. Its seat in a match is held for the
  // account at once too, so the new tab's hello hands it back.
  for (const other of clients.values()) {
    if (other.accountId === who.accountId) {
      other.ws.close(4409, 'this account connected somewhere else');
      for (const mm of matchmakers) mm.removeEverywhere(other.id, now, 'drop');
      leaveMatchesOnDrop(other, now);
    }
  }

  const id = nextClientId++;
  const probes = new ProbeClock();
  const client: Client = {
    id,
    ws,
    accountId: who.accountId,
    name: who.name,
    guest: who.guest,
    sessionId: who.sessionId,
    budgetKey: budgetKey(ip),
    country: countryOf(req.headers['cf-ipcountry']),
    mobile: isMobileAgent(req.headers['user-agent']),
    browser: browserOf(req.headers['user-agent']),
    system: systemOf(req.headers['user-agent']),
    pings: [],
    gaps: [],
    fps: [],
    quality: null,
    pace: new SnapPace({
      now: () => performance.now(),
      buffered: () => ws.bufferedAmount,
      oldestProbe: () => probes.oldestSentAt(),
    }),
    textBytes: 0,
    matchId: null,
  };
  clients.set(id, client);
  // The round trip as the player lives it: a probe every few seconds that
  // the game in the browser echoes at once, timed from its sending to its
  // echo. A message of the game's own rather than a WebSocket ping, which
  // a proxy on the way (Cloudflare, Caddy) may answer itself: this one has
  // to reach the page and come back, the page's own delay included. The
  // last ones are kept for the seat report (median and worst).
  // An echo that comes back after the next probe went out is timed all the
  // same (server/socket_budget.ts): a stall of up to a minute is counted at
  // its full length.
  const pinger = setInterval(() => {
    if (ws.readyState !== ws.OPEN) return;
    send(id, { t: 'probe', n: probes.send(performance.now()) });
  }, PING_EVERY_MS);
  // A connection on a fifth of the stream is asked again each second
  // (server/snap_pace.ts wantsProbe), so it is back to every tick about
  // a second after it can take them, not at its next regular probe.
  const catchUp = setInterval(() => {
    if (ws.readyState !== ws.OPEN || !client.pace.wantsProbe) return;
    send(id, { t: 'probe', n: probes.send(performance.now(), true), x: true });
  }, CATCH_UP_PROBE_MS);
  const probeAnswered = (n: unknown, fps: unknown, q: unknown, gap: unknown): void => {
    const rtt = probes.answered(n, performance.now());
    if (rtt === null) return;
    client.pace.echoed(rtt);
    // Keep pacing live, but do not attribute an invite or a result card's
    // samples to the next seat that reuses this connection.
    if (royale.waiting(id)) return;
    // The seat's figures are the regular probes': see ProbeClock.send.
    if (probes.lastWasExtra) return;
    client.pings.push(rtt);
    if (client.pings.length > PINGS_KEPT) client.pings.shift();
    // What the page says of itself over the same stretch, one for one:
    // of a match it draws, never of a menu (server/seat_report.ts).
    const said = echoSample(fps, q, gap);
    client.gaps.push(said.gap);
    if (client.gaps.length > PINGS_KEPT) client.gaps.shift();
    if (said.fps !== null) {
      client.fps.push(said.fps);
      if (client.fps.length > PINGS_KEPT) client.fps.shift();
    }
    if (said.quality !== null) client.quality = seeQuality(client.quality, said.quality);
  };
  send(id, { t: 'welcome', clientId: id, name: who.name });

  // What the socket may send (server/socket_budget.ts): sixty messages a
  // second, with two seconds of them in hand, so the burst a stalled
  // connection delivers at once reaches the match whole, its newest
  // orders too. What it refused is told once, when the socket closes.
  const budget = new MessageBudget();
  // Entry follows hello immediately. A notice sends this socket back to
  // the menu, so its queued pick must not claim a second seat.
  let wrongScreen = false;
  const heldClassic = (): boolean => holdsClassic(client.accountId);
  ws.on('message', (data) => {
    // A socket being closed (taken over by another tab) has already left
    // its queues and its match: a late message must not put it back.
    if (ws.readyState !== ws.OPEN) return;
    if (wrongScreen) return;
    const raw = data.toString();
    if (raw.length > MAX_MSG_BYTES) return;
    if (!budget.take(performance.now())) return;
    const now = Date.now();

    const msg = parseClientMsg(raw);
    if (!msg) return;
    if (resumeOnly && msg.t !== 'hello') return;
    if (
      royale.waiting(id) &&
      msg.t !== 'solo_start' &&
      msg.t !== 'solo_again' &&
      msg.t !== 'solo_continue' &&
      msg.t !== 'leave' &&
      msg.t !== 'probe'
    )
      return;
    if (msg.t === 'solo_host' && heldClassic()) {
      send(id, { t: 'error', message: 'Return to your current match first.' });
      return;
    }

    if (msg.t === 'hello') {
      community.leaveMenu(client.accountId);
      if (resumeOnly || msg.resumeSolo !== undefined) {
        if (
          !resumeOnly ||
          msg.screen !== 'royale' ||
          !msg.resumeSolo ||
          heldClassic() ||
          !royale.resumeSolo(client, msg.resumeSolo)
        ) {
          wrongScreen = true;
          ws.close(SOLO_RESUME_GONE);
          return;
        }
        resumeOnly = false;
        return;
      }
      if (client.matchId === null) {
        const message = rejoinNotice(msg.screen, heldClassic(), royale.reserved(client.accountId));
        if (message) {
          wrongScreen = true;
          send(id, { t: 'error', message });
          return;
        }
      }
      // Identity was settled on the upgrade, so hello carries none: it
      // only asks whether a live match is still holding this account's
      // seat. If it is, hand it back (the bot stand-in steps aside); the
      // later queue/lobby message is then ignored by the in-match guard.
      // Keyed on the account, so the seat comes back on whatever device
      // the player reconnects from.
      // A held seat whose match is gone gives nothing back, and the
      // royale's own rejoin still gets its turn (server/classic_rejoin.ts).
      const back = rejoinClassic(rejoins, matches, client.accountId, id);
      if (back) {
        const { seat, entry, start } = back;
        client.matchId = seat.matchId;
        // A private lobby's member plays its match on this socket now.
        matchmaker.enteredMatch(id, client.accountId, seat.matchId, now);
        send(id, {
          ...start,
          ...forgedPayload(entry.match),
          ...teamsPayload(entry.match),
          ...seatTags(entry, seat.unitId),
        });
        takenSeat(client, entry);
        tellSeat(entry, 'back', seat, id);
        console.log(`match ${seat.matchId}: ${seat.name} reconnected`);
      } else royale.rejoin(client);
      // A Thornfray's seat comes back only by entering it again (the
      // 'thornfray' message, ThornfrayService.enter): every flow says hello.
      return;
    }

    // A client already seated in a live match cannot re-enter matchmaking
    // (review F.2: interleaved double-match snapshots corrupted the mirror).
    const inMatch = client.matchId !== null;
    // Capacity gate at the entry points: a full server refuses new games
    // politely instead of degrading every running one.
    const atCapacity = matches.size + royale.load() + thornfray.load() >= MAX_MATCHES;
    const refuseCapacity = (): void =>
      send(id, { t: 'error', message: 'The server is at capacity, try again in a bit.' });
    // A Guest has the public queue, the private lobby and the match it
    // lands in (ADR 0024, ADR 0036); spectating and the Forge queue still
    // need an account.
    if (client.guest && guestRefused(msg)) {
      send(id, { t: 'error', message: 'This needs an account.' });
      return;
    }
    // A Thornfray's own messages, and every message of a seat in one or of
    // a person in its gathering; then the battle royale's.
    if (msg.t === 'chat') {
      talk(client, msg.text, now);
      return;
    }
    if (thornfray.handle(client, msg)) return;
    // The battle royale's own messages, and every message of a seat in one.
    if (royale.handle(client, msg)) return;
    // A seat this account's dropped tab left in a running 5v5 is its way
    // back: a reload hands it back, so no other tab takes a second seat.
    if (!inMatch && classicDoorRefused(msg.t, heldClassic)) {
      send(id, {
        t: 'error',
        message: 'Your seat in a match is waiting for you. Reload to return to it.',
      });
      return;
    }
    // One mode per line: a royale, a Thornfray or a 5v5 this account plays
    // from another tab keeps every door into a 5v5 shut until that tab
    // leaves (else a second tab could drop into a live 5v5, even the same
    // match on the other side).
    if (
      !inMatch &&
      classicDoorRefused(
        msg.t,
        () =>
          royale.playing(client.accountId) ||
          thornfray.holds(client.accountId) ||
          playsClassic(client.accountId),
      )
    ) {
      send(id, { t: 'error', message: 'You are already in another match.' });
      return;
    }
    switch (msg.t) {
      case 'queue': {
        if (inMatch) break;
        // Rated-match leavers sit out a short lockout before requeueing.
        const locked = rejoins.queueLockRemaining(client.accountId, now);
        if (locked > 0) {
          send(id, {
            t: 'error',
            message: `You left a rated match. The queue unlocks in ${Math.ceil(locked / 1000)}s.`,
          });
          break;
        }
        // Nobody waiting and a public match under way with people in it:
        // take a bot's seat there instead of a queue of one (ADR 0025).
        // It opens no new match, so capacity does not stand in the way.
        if (msg.forge !== true && matchmaker.queuedCount === 0 && dropInto(client)) break;
        if (atCapacity) refuseCapacity();
        else {
          // One seat across both queues: entering one leaves the other.
          const mm = msg.forge === true ? forgeMatchmaker : matchmaker;
          for (const other of matchmakers) if (other !== mm) other.removeEverywhere(id, now);
          mm.addToQueue(id, client.name, now);
        }
        break;
      }
      case 'start_now':
        if (!inMatch) for (const mm of matchmakers) mm.startNow(id, now);
        break;
      case 'leave': {
        for (const mm of matchmakers) mm.removeEverywhere(id, now, 'leave');
        // A deliberate walk-out from a live match: hand the champion to a
        // bot for good and hold NO seat reservation. Reservations are for
        // dropped connections; a player who chose to leave (end screen,
        // escape menu) must not be pulled back in by their next queue.
        const leftMatchId = client.matchId;
        if (leftMatchId !== null) {
          const entry = matches.get(leftMatchId);
          if (entry && !entry.match.players.has(id)) {
            // A spectator walking out only stops watching: no bot
            // takeover, no penalty, no team notice.
            client.matchId = null;
            entry.match.removeSpectator(id);
          } else if (entry) {
            walkOutOfMatch(client, entry, leftMatchId);
          } else {
            client.matchId = null;
            rejoins.drop(client.accountId);
          }
        }
        break;
      }
      // The private lobby's doors (server/lobby_doors.ts): the budgets of
      // the connection, the capacity, and every refusal inside a lobby a
      // notice on it.
      case 'create_lobby':
      case 'join_lobby':
      case 'lobby_team':
      case 'queue_party':
      case 'start_lobby':
      case 'lobby_remove':
        if (!inMatch && isLobbyDoor(msg)) lobbyDoor(msg, client, atCapacity, lobbyDoors, now);
        break;
      case 'spectate': {
        if (inMatch) break;
        const target = typeof msg.matchId === 'number' ? matches.get(msg.matchId) : undefined;
        if (!target || target.endedAt !== null || target.abandonedAt !== null) {
          send(id, { t: 'error', message: 'That match is over or gone.' });
          break;
        }
        if (!target.match.addSpectator(id, msg.team === 1 ? 1 : 0)) {
          send(id, { t: 'error', message: 'That match has no spectator slots left.' });
          break;
        }
        client.matchId = msg.matchId as number;
        send(id, {
          t: 'match_start',
          selfUnitId: 0,
          team: msg.team === 1 ? 1 : 0,
          ...forgedPayload(target.match),
          ...teamsPayload(target.match),
        });
        break;
      }
      case 'pick':
        for (const mm of matchmakers) {
          mm.pick(id, msg.championId, msg.sigils, msg.skin, msg.bot, msg.lane);
        }
        break;
      // A lane claim at champion select (ADR 0026). Its own case, never the
      // default below: a late one (a click racing match_start) must not be
      // recorded on the replay or reset the AFK clock. Outside a select the
      // matchmakers ignore it.
      case 'lane':
        for (const mm of matchmakers) mm.setLane(id, msg.lane);
        break;
      case 'ping': {
        if (client.matchId === null) break;
        const entry = matches.get(client.matchId);
        const player = entry?.match.players.get(id);
        if (!entry || !player) break;
        // Position-bearing pings always stay within a team.
        if (isFiniteVec(msg.x, msg.z)) {
          for (const cid of entry.match.teamRecipients(id)) {
            send(cid, {
              t: 'ping',
              from: player.name,
              team: player.team,
              x: msg.x,
              z: msg.z,
            });
          }
        }
        break;
      }
      // The echo of the round-trip probe (above). Never a match command.
      case 'probe':
        probeAnswered(msg.n, msg.fps, msg.q, msg.gap);
        break;
      // The client's match is on screen (src/main.ts): for the seat
      // report's load time. Never a match command.
      case 'loaded': {
        if (client.matchId === null) break;
        const champion = matches.get(client.matchId)?.match.markLoaded(id, doorOnWire(msg.ms));
        if (champion) tellStarted(client.accountId, 'classic', champion);
        break;
      }
      // A first step done, or the guide hidden (src/ui/first_steps.ts):
      // for the seat report, a known step or nothing. Never a match command.
      case 'step': {
        const step = stepOnWire(msg.id);
        if (client.matchId === null || step === null) break;
        matches.get(client.matchId)?.match.noteStep(id, step);
        break;
      }
      default: {
        if (client.matchId === null) return;
        const entry = matches.get(client.matchId);
        if (entry) entry.match.handleCommand(id, msg);
      }
    }
  });

  ws.on('close', () => {
    clearInterval(pinger);
    clearInterval(catchUp);
    const stream = streamLine(id, client.textBytes, req.socket.bytesWritten, ws.extensions);
    if (stream) console.log(stream);
    if (budget.dropped > 0) {
      console.log(
        `[ws] client ${id} sent past its budget: ${budget.dropped} of ${budget.taken + budget.dropped} messages refused`,
      );
    }
    connections.release(ip);
    // A drop, not a leave: a private lobby waits for this member through a
    // grace (a reload keeps the lobby), and a seat in its play stays held.
    for (const mm of matchmakers) mm.removeEverywhere(id, Date.now(), 'drop');
    leaveMatchesOnDrop(client, Date.now());
    clients.delete(id);
  });
});

// --- The world loop: fixed-step accumulator, guarded per match ---

// The loop's own numbers (server/tick_meter.ts): a line every five seconds
// while a match is on, and the last window on /healthz.
const meter = new TickMeter(Date.now());

// However a match closes, a private lobby playing it reopens (ADR 0036).
const closing = {
  matches,
  rejoins,
  clients,
  send,
  over: (matchId: number) => {
    for (const mm of matchmakers) mm.matchOver(matchId, Date.now());
  },
};

let last = Date.now();
let acc = 0;
setInterval(() => {
  const now = Date.now();
  acc += Math.min(now - last, 500);
  last = now;
  for (const mm of matchmakers) mm.tickClock(now);
  let ran = 0;

  // Reap abandoned matches whose rejoin grace ran out.
  for (const [matchId, entry] of matches) {
    if (entry.abandonedAt !== null && now - entry.abandonedAt > REJOIN_GRACE_MS) {
      // A spectator may still be watching: closeMatch frees them too.
      closeMatch(closing, matchId);
      console.log(`match ${matchId} reaped: rejoin grace expired`);
    }
  }

  while (acc >= TICK_MS) {
    acc -= TICK_MS;
    const tickStart = performance.now();
    for (const [matchId, entry] of matches) {
      try {
        entry.match.tick();
        // What the tick earned the human seats of a public queue match
        // (ADR 0027), banked on each line and told to that player alone.
        if (entry.points) {
          const seats = humanSeats(
            entry.match.players.values(),
            (cid) => clients.get(cid)?.accountId ?? null,
          );
          bankAwards(
            entry.points.observe(entry.match.sim, entry.match.lastEvents, seats),
            bankPoints,
            (cid, msg) => {
              entry.match.notePoints(cid, msg.delta);
              send(cid, msg);
            },
          );
        }
        if (entry.botSeats.size > 0) {
          entry.ledger.observe(entry.match.sim.tickCount, entry.match.lastEvents, entry.match.sim);
        }
        const score = entry.match.sim.tickCount % 40 === 0 ? entry.match.buildScore() : null;
        const over = entry.match.sim.winner !== null;
        const tickEvents = entry.match.lastEvents;
        for (const player of entry.match.players.values()) {
          const pace = clients.get(player.clientId)?.pace;
          const events = pacedEvents(pace, entry.match, tickEvents, over);
          const snap = events ? entry.match.buildSnapshotFor(player.clientId, events) : null;
          if (snap) send(player.clientId, snap);
          if (score) send(player.clientId, score);
        }
        for (const cid of entry.match.spectators.keys()) {
          // The watch screen never echoes the probe: no pace of its own.
          const events = pacedEvents(undefined, entry.match, tickEvents, over);
          const snap = events ? entry.match.buildSpectatorSnapshotFor(cid, events) : null;
          if (snap) send(cid, snap);
          if (score) send(cid, score);
        }
        // AFK sweep: a connected player silent for two minutes in a live
        // match with other humans walks out (bot takeover, penalty when
        // rated); a solo-vs-bots match harms nobody and is left alone.
        // A seat nearly there is warned first (server/afk.ts), once.
        if (
          entry.match.sim.tickCount % AFK_SWEEP_TICKS === 0 &&
          entry.match.sim.winner === null &&
          entry.match.players.size >= 2
        ) {
          const sweep = entry.match.afkSweep();
          for (const cid of sweep.warn) send(cid, { t: 'afk_warn', s: AFK_WARN_SECONDS });
          for (const cid of sweep.remove) {
            const c = clients.get(cid);
            if (!c) continue;
            send(cid, {
              t: 'error',
              message: 'Removed for inactivity: a bot takes your champion over.',
            });
            walkOutOfMatch(c, entry, matchId, 'idle');
            console.log(`match ${matchId}: ${c.name} removed for inactivity`);
          }
        }
        if (entry.match.sim.winner !== null && entry.endedAt === null) {
          entry.endedAt = now;
          // A private lobby playing it reopens at once, so Back to the
          // lobby from the end screen finds it open.
          for (const mm of matchmakers) mm.matchOver(matchId, now);
          const winner = entry.match.sim.winner;
          if (entry.publicQueue || entry.challenge)
            recordSocial(() => community.settle(roomPrefix + matchId, roomSeats(matchId), winner));
          for (const p of entry.match.players.values()) {
            const c = clients.get(p.clientId);
            if (c) reportSeat(c, entry, 'ended');
            if (c && entry.points && !p.coach && p.stats.orders > 0) {
              const u = entry.match.sim.units.get(p.unitId);
              if (u?.championId)
                finishProgress(c.accountId, {
                  mode: 'classic',
                  champion: u.championId,
                  won: p.team === entry.match.sim.winner,
                  kills: u.kills,
                  assists: u.assists,
                  takedowns: u.kills + u.assists,
                  ...entry.skins.rest(c.accountId, u.kills + u.assists),
                  points: p.stats.points,
                });
            } else if (c && !p.coach && p.stats.orders > 0) {
              // A private lobby or the Forge queue pays no points; its
              // takedowns still count toward the skin.
              const seat = seatTakedowns(c, entry);
              if (seat)
                countSkin(
                  c.accountId,
                  seat.champion,
                  entry.skins.take(c.accountId, seat.total),
                  'classic',
                );
            }
          }
          // Record the finished match once, the moment the winner lands:
          // seats still held by a connected human carry their player id.
          const accountIdByUnit = new Map<number, number>();
          // A Guest's seat is recorded like a house bot's (ADR 0024), and
          // so is a seat taken mid-match (ADR 0025).
          for (const p of entry.match.players.values()) {
            const c = clients.get(p.clientId);
            if (c && !c.guest && !entry.dropIns.has(c.accountId)) {
              accountIdByUnit.set(p.unitId, c.accountId);
            }
          }
          // Rating policy (server/rating.ts, server/match_rating.ts): only
          // public-queue matches with an OWNED seat on each side are rated,
          // by hand or by the account's bot; every owned seat on a team
          // moves together, each on the rating of its way. A Forge match
          // reads and moves the Forge queue's own rating (ADR 0011), same
          // policy, own ladder. A coach who closed the tab is still rated:
          // the bot seat is the account's, connected or not.
          const owned: OwnedSeat[] = [];
          for (const p of entry.match.players.values()) {
            if (p.coach) continue;
            const pid = accountIdByUnit.get(p.unitId);
            if (pid !== undefined && registry.findById(pid)) {
              owned.push({ accountId: pid, team: p.team, way: 'hand' });
            }
          }
          const ways = new Map<number, 'bot'>();
          for (const [unitId, seat] of entry.botSeats) {
            const u = entry.match.sim.units.get(unitId);
            if (!u || !registry.findById(seat.accountId)) continue;
            accountIdByUnit.set(unitId, seat.accountId);
            ways.set(unitId, 'bot');
            owned.push({ accountId: seat.accountId, team: u.team, way: 'bot', botId: seat.botId });
          }
          // The seat's rated subject (ADR 0016): the bot on a bot seat, the
          // account on a hand seat, the Forge's own rating in its queue.
          const book: RatingBook = {
            read: (seat) => {
              if (seat.way === 'bot') return botStore.botRating(seat.botId ?? '', 'live').rating;
              if (entry.forge) return forgeStore.forgeRating(seat.accountId).rating;
              return registry.findById(seat.accountId)?.rating ?? BASE_RATING;
            },
            apply: (seat, delta) => {
              if (seat.way === 'bot') {
                botStore.applyBotRating(seat.botId ?? '', seat.accountId, 'live', delta);
              } else if (entry.forge) forgeStore.applyForgeRating(seat.accountId, delta);
              else registry.applyRating(seat.accountId, delta);
            },
          };
          const outcome = rateMatch(owned, entry.match.sim.winner, entry.ratedEligible, book);
          const rated = outcome.rated;
          const deltas = new Map<number, number>();
          for (const r of outcome.results) deltas.set(r.accountId, r.delta);
          // Tell each connected owner what the match did to their rating;
          // the end screen shows it next to the final scoreboard.
          for (const p of entry.match.players.values()) {
            const pid = accountIdByUnit.get(p.unitId);
            const result = outcome.results.find(
              (r) => r.accountId === pid && r.way === (p.coach ? 'bot' : 'hand'),
            );
            if (pid === undefined || !result) continue;
            send(p.clientId, {
              t: 'match_result',
              rated,
              delta: result.delta,
              rating: result.rating,
              ...(entry.forge ? { queue: 'forge' as const } : {}),
              ...(p.coach ? { way: 'bot' as const } : {}),
            });
          }
          // Save the replay first so the match record can point at it.
          let replayId: number | undefined;
          if (entry.match.replayComplete) {
            try {
              saveJsonAtomic(path.join(REPLAYS_DIR, `${matchId}.json`), {
                version: REPLAY_VERSION,
                // What the match ran on: a replay is a re-simulation, so
                // a record whose content has moved plays a different
                // match and the viewer must refuse it.
                content: contentFingerprint(starOrchard()),
                seed: entry.match.seed,
                picks: entry.match.replayPicks,
                events: entry.match.replayEvents,
                ticks: entry.match.sim.tickCount,
                // A forged id means nothing outside its match: the replay
                // carries the definitions themselves (ADR 0010).
                ...forgedPayload(entry.match),
                ...(entry.match.snow ? { snow: true as const } : {}),
              });
              replayId = matchId;
              pruneNumberedJson(REPLAYS_DIR, REPLAY_KEEP, heldReplayIds());
            } catch (err) {
              console.error('replay save failed', err);
            }
          }
          const score = entry.match.buildScore();
          if (score.t === 'score') {
            const rec = buildMatchRecord(
              score.rows,
              accountIdByUnit,
              entry.match.sim.winner,
              entry.match.sim.time,
              now,
              { rated, deltas, ways, ...(entry.forge ? { queue: 'forge' as const } : {}) },
              replayId,
            );
            matchLog.push(rec);
            noteRatedMatch(rec);
            try {
              appendJsonl(MATCHES_FILE, rec);
            } catch (err) {
              console.error('match log append failed', err);
            }
            payLaurels(rec);
            console.log(`match ${matchId} recorded (${accountIdByUnit.size} human seat(s))`);
            // The bot seats' Records: the same rows and the ledger's report,
            // kind live, the rating movement when there was one.
            const report = entry.ledger.report();
            for (const [unitId, seat] of entry.botSeats) {
              if (seat.botId === undefined) continue;
              const u = entry.match.sim.units.get(unitId);
              if (!u) continue;
              const delta = deltas.get(seat.accountId);
              try {
                addEntry(botStore, seat.botId, seat.accountId, {
                  kind: 'live',
                  at: now,
                  seed: entry.match.seed,
                  team: u.team,
                  winner: entry.match.sim.winner,
                  ticks: entry.match.sim.tickCount,
                  version: seat.version ?? 1,
                  edited: false,
                  botUnitId: unitId,
                  score: score.rows,
                  report,
                  replayId: replayId ?? null,
                  ...(rated && delta !== undefined ? { ratingDelta: delta } : {}),
                });
              } catch (err) {
                console.error('record entry failed', err);
              }
            }
          }
        }
        if (entry.endedAt !== null && now - entry.endedAt > MATCH_LINGER_MS) {
          closeMatch(closing, matchId);
          console.log(`match ${matchId} closed`);
        }
        entry.failures = 0;
      } catch (err) {
        console.error(`match ${matchId} tick failed`, err);
        entry.failures += 1;
        if (entry.failures > 200) {
          closeMatch(closing, matchId);
          console.error(`match ${matchId} force-closed after repeated tick failures`);
        }
      }
    }
    // The battle royale's matches and the Thornfrays, inside the same
    // measured tick.
    royale.tick();
    thornfray.tick();
    if (matches.size + royale.matches.size + thornfray.entries.size > 0) {
      meter.tick(performance.now() - tickStart, ran > 0);
    }
    ran++;
  }
  const report = meter.report(
    now,
    [...matches.values()].filter((e) => e.endedAt === null).length +
      royale.matches.size +
      thornfray.entries.size,
    clients.size,
  );
  if (report && report.ticks > 0) console.log(formatTickReport(report));
}, 25);

// Last-resort guards: a throw outside the per-match try/catch must never
// take down every live match silently. Log loudly and keep serving; the
// per-match failure counter already contains repeated sim faults.
process.on('uncaughtException', (err) => {
  console.error('uncaught exception (server kept alive)', err);
});
process.on('unhandledRejection', (err) => {
  console.error('unhandled rejection (server kept alive)', err);
});

// Graceful stop: close the sockets so clients get a clean disconnect notice
// instead of a timeout.
for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    console.log(`${sig}: shutting down`);
    // Write the session expiry extensions that touch() only made in
    // memory, so a restart does not send everyone back to the login form,
    // and the points banked since the last flush (ADR 0027).
    sessions.flush();
    registry.flush();
    guests.flush();
    for (const c of clients.values()) c.ws.close();
    wss.close();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000).unref();
  });
}

// The ladder's points reach disk on a timer and at shutdown, never on
// every minion (ADR 0027): a hard kill loses at most one interval of them,
// and a quiet interval writes nothing.
const POINTS_FLUSH_MS = 15_000;
setInterval(() => {
  registry.flush();
  guests.flush();
}, POINTS_FLUSH_MS).unref();

// Housekeeping, hourly. None of this is load bearing: an expired session
// and a spent link are already refused on read, and a lapsed email claim
// is released the moment somebody asks for the address. This only stops
// the three files growing with records nothing will ever ask about again.
setInterval(() => {
  const now = Date.now();
  const sessionsDropped = sessions.purgeExpired(now);
  const tokensDropped = tokens.purgeExpired(now);
  const claimsReleased = registry.purgeExpiredClaims(now);
  // In memory and minutes old, so this is the one that would never grow
  // anyway; swept here so nothing is left holding a state from last week.
  discordFlows.purge(now);
  friends.prune(now);
  recordSocial(() => community.prune(now));
  recordSocial(() => commons.prune(now));
  // A Guest's line a year unseen leaves the ladder (ADR 0027).
  guests.purgeExpired(now);
  // Rate-limit windows are a minute long; addresses idle past one go.
  apiLimiter.purge(now);
  commonsReads.purge(now);
  // The private lobby's budgets and the codes issued a day ago and more.
  codeGuard.purge(now);
  // Quota events older than the day window will never be counted again.
  forgeStore.pruneQuotaEvents(now - DAY_MS);
  botStore.pruneArenaEvents(now - DAY_MS);
  // Reports older than a week have been briefed and coached on already.
  botStore.pruneBotReports(now - 7 * DAY_MS);
  if (sessionsDropped + tokensDropped + claimsReleased > 0) {
    console.log(
      `housekeeping: ${sessionsDropped} session(s), ${tokensDropped} link(s), ` +
        `${claimsReleased} email claim(s) released after ${Math.round(CLAIM_TTL_MS / 86_400_000)} days`,
    );
  }
}, 60 * 60_000).unref();

// The disk line again once a day, so a filling volume is seen between
// deploys and the part of the data that grows is named.
setInterval(() => logDiskUse(DATA_DIR), DAY_MS).unref();

// The Arena's rounds: checked every minute, run when due, one round at a
// time; the round stamps itself first so a crash never replays it.
let arenaRoundRunning = false;
setInterval(() => {
  // The night: once a day, after the rounds, every deposited bot is
  // briefed and coached, one after another on the same runner.
  if (!arenaRoundRunning && nightDue(botStore.arenaLastNightAt(), Date.now())) {
    arenaRoundRunning = true;
    botStore.setArenaLastNightAt(Date.now());
    void runNight(nightCoachDeps)
      .catch((err) => console.error('night coach failed', err))
      .finally(() => {
        arenaRoundRunning = false;
      });
    return;
  }
  if (arenaRoundRunning || !roundDue(arenaDeps)) return;
  arenaRoundRunning = true;
  void runArenaRound(arenaDeps)
    .catch((err) => console.error('arena round failed', err))
    .finally(() => {
      arenaRoundRunning = false;
    });
}, 60_000).unref();

server.listen(PORT, () => {
  console.log(`claude-of-legends server on :${PORT} (serving ${DIST})`);
  // Said at boot so a misconfigured relay is found now, rather than the
  // first time a player forgets their password.
  console.log(`mail: ${mailer.description}, links point at ${ORIGIN}`);
  console.log(
    `arena: ${arenaRunner.hasWorker ? 'worker thread' : 'inline (no worker bundle found)'}`,
  );
  console.log(
    DISCORD
      ? `discord: sign-in on, redirect ${DISCORD.redirectUri}${
          DISCORD.guild
            ? `, auto-join into guild ${DISCORD.guild.id}`
            : ', no auto-join (no DISCORD_BOT_TOKEN and DISCORD_GUILD_ID set)'
        }`
      : 'discord: off (no DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET set)',
  );
  console.log(
    `edge: ${EDGE.hops} trusted proxy hop(s), origins ${
      EDGE.origins.length > 0 ? EDGE.origins.join(' ') : 'same-host only'
    }`,
  );
  console.log(
    STATS_ON
      ? `stats: on, ${STATS_SCRIPT} tagged for site ${STATS_WEBSITE_ID}`
      : STATS_WEBSITE_ID === ''
        ? 'stats: off (no STATS_WEBSITE_ID set)'
        : 'stats: off (STATS_WEBSITE_ID is not a site id)',
  );
  // In dev the vite server owns the client and this warning is expected
  // noise only when dist was never built; in production it means the image
  // or the start script skipped `pnpm build`.
  void stat(path.join(DIST, 'index.html')).catch(() => {
    console.warn('dist/index.html not found: the client is not built (run "pnpm build")');
  });
});
