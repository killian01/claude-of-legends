// The front door: what a visitor sees before anything else, and the only
// screen reachable without an account (ADR 0006).
//
// A page of full-width bands, read top to bottom. The first screen is the
// game's name over its painting and shortcuts to the 5v5 and Respawn as a
// Guest, who needs no account and scores on the ladder from the first match
// (ADR 0024, ADR 0027). Under it, who the visitor is in the game (the own
// panel), the five ways to play, the champions, the news, the ladder of
// every human, the account that keeps those points on every device and
// opens the rest, and the open repository.
// A page an invite link opened carries the invitation to that private
// lobby in a band under the bar (ui/invite_card.ts, ADR 0036).
// The chrome it shares with the signed-in home lives in ui/page.ts.

import { CODE_MAX } from '../game/invite';
import { rememberPendingJoin, tabStore } from '../game/lobby_memory';
import { appNav } from '../game/nav';
import { updateSettings } from '../game/settings';
import { loadLanding, untilLanded } from '../net/landing';
import { type AuthedAccount, type AuthFormControl, buildAuthForm } from './auth';
import { setPortrait } from './champion_art';
import type { DiscordResult } from './discord_entry';
import { type InviteCard, mountInviteCard } from './invite_card';
import {
  CONTRIBUTE_LEAD,
  CONTRIBUTE_TITLE,
  CONTRIBUTE_WAYS,
  DONATE_CTA,
  DONATE_LINE,
} from './landing_contribute';
import { mountEmbers } from './landing_embers';
import { CODE_JOIN, CODE_PROMPT, CODE_WRONG, codePlay } from './landing_invite';
import { markOwnRow, mountLandingLadder } from './landing_ladder';
import {
  accountCardWords,
  LANDING_MODES,
  type LandingDoor,
  type LandingPlay,
  WAYS_LABEL,
} from './landing_modes';
import { compactPresence, mountPresence } from './landing_presence';
import {
  championGuide,
  door,
  heroButtons,
  mapChoices,
  mountHero,
  previewLadder,
} from './landing_preview/preview';
import { revealOnScroll } from './landing_reveal';
import { DISCORD, DONATE, PRIVACY, REPO } from './links';
import { el, ensureMenuCss } from './menu';
import { allNews, countdownText, dayText, isPinned, newsTeaser, orderNews } from './news';
import type { NewsEntry } from './news_entries';
import { newsImageUrl } from './news_images';
import { openNews } from './news_section';
import { weekLine } from './own_panel';
import { mountOwnPanel, type OwnPanel } from './own_panel_view';
import { buildPage, ensurePageCss, navLink } from './page';
import { progressPanel } from './progress_panel';
import { buildRepoLink } from './repo_link';

// How many news stand on the page, newest first; the section holds the rest.
export const NEWS_SHOWN = 3;

// Only what the landing page adds to the shared chrome.
const CSS = `
/* The page is bands edge to edge: each sets its own side padding from one
   measure, so every band keeps the same two edges at every width. */
.pg.land { --pad: clamp(16px, 5vw, 96px); --hair: rgba(160, 180, 220, 0.14);
  background: #070b14; }
.pg.land .pg-inner { padding: 0; }

/* The bar stays at the top of the page as it scrolls, with the way to play
   at its right: whatever band the reader is in, the match is one press away. */
.pg.land .pg-bar { position: sticky; top: 0; z-index: 6; min-height: 64px; gap: 28px;
  padding: 0 var(--pad); background: rgba(10, 14, 23, 0.94);
  border-bottom: 1px solid var(--hair); backdrop-filter: blur(8px); }
.pg.land .pg-bar-links { padding: 0; }
.pg.land .pg-bar a, .pg.land .pg-bar button { color: #c9d6ea; font-size: 12.5px; }
.pg.land .pg-bar a:hover, .pg.land .pg-bar button:hover { color: #f6ecd0; }
.pg.land .pg-bar-right { gap: 22px; }
.pg.land .pg-bar button.pg-bar-play { min-height: 40px; padding: 0 20px; border-radius: 4px;
  color: #14100a; background: #d9b45a; font-weight: 800; letter-spacing: 1.4px;
  transition: background 0.15s ease; }
.pg.land .pg-bar button.pg-bar-play:hover { color: #14100a; background: #f0d27e; }
.pg.land .pg-bar button.pg-bar-sign[hidden] { display: none; }
/* The bar's sections underline themselves from the middle out. */
.pg.land .pg-bar-links button { position: relative; padding-bottom: 2px; }
.pg.land .pg-bar-links button::after { content: ''; position: absolute; left: 50%; right: 50%;
  bottom: -2px; height: 1px; background: #e6d7a8; transition: left 0.25s ease, right 0.25s ease; }
.pg.land .pg-bar-links button:hover::after { left: 0; right: 0; }
/* The bar never crowds its own sections: as the window narrows, the links
   that also stand in the foot leave it, the farthest from a match first. */
@media (max-width: 1380px) { .pg.land .pg-bar-right > a.pg-bar-far { display: none; } }
@media (max-width: 1220px) { .pg.land .pg-bar-right > a.pg-bar-mid { display: none; } }
@media (max-width: 1000px) { .pg.land .pg-bar-right > a.pg-bar-near { display: none; } }
/* A narrow screen keeps the name and the way to play: the sections are a
   scroll away and the three links stand in the foot. */
@media (max-width: 900px) {
  .pg.land .pg-bar { flex-wrap: nowrap; padding-top: 0; }
  .pg.land .pg-bar-links, .pg.land .pg-bar-right > a,
  .pg.land .pg-bar button.pg-bar-sign { display: none; }
}

/* The first screen: the lockup, what the game is, the news that it is
   ranked with no account, and the one gold button, centered over the
   painting. It takes the height the bar and the own panel leave, so the
   three share the first screen of a laptop and of a phone held upright. */
.pg.land .pg-hero { display: flex; flex-direction: column; align-items: center;
  justify-content: center; text-align: center; max-width: none; margin: 0;
  padding: clamp(18px, 4vh, 44px) var(--pad) clamp(20px, 4vh, 40px);
  gap: clamp(12px, 2vh, 20px);
  min-height: clamp(440px, calc(100svh - 64px - 128px), 780px); }
/* The gold button: the page's one call to play, and the one thing that
   breathes. A visitor who reads nothing still sees where to press. */
.pg.land .menu-btn.pg-play { position: relative; overflow: hidden; display: inline-flex;
  align-items: center; justify-content: center; width: auto; margin: 10px 0 0;
  min-height: clamp(56px, 8vh, 76px); padding: 0 clamp(24px, 4vw, 64px); border-radius: 4px;
  font-family: Cinzel, Georgia, serif; font-size: clamp(15px, 1.7vw, 24px); font-weight: 800;
  letter-spacing: 1.6px; text-transform: uppercase; color: #14100a; border: 1px solid #f3dc9a;
  background: linear-gradient(180deg, #f6e3a6 0%, #e2bf64 55%, #c99a3c 100%);
  box-shadow: 0 0 0 6px rgba(217, 180, 90, 0.16), 0 14px 60px rgba(217, 180, 90, 0.4),
    inset 0 1px 0 rgba(255, 250, 225, 0.8);
  transition: transform 0.15s ease, box-shadow 0.2s ease, filter 0.2s ease; }
.pg.land .menu-btn.pg-play:hover { transform: translateY(-1px); filter: brightness(1.08); }
.pg.land .menu-btn.pg-play.glow { animation:
  land-rise 0.8s cubic-bezier(0.2, 0.7, 0.2, 1) 0.6s backwards,
  land-try-halo 3.2s ease-in-out 1.8s infinite; }
@keyframes land-try-halo {
  0%, 100% { box-shadow: 0 0 0 6px rgba(217, 180, 90, 0.16), 0 14px 60px rgba(217, 180, 90, 0.4),
    inset 0 1px 0 rgba(255, 250, 225, 0.8); }
  50% { box-shadow: 0 0 0 9px rgba(243, 217, 142, 0.3), 0 14px 90px rgba(240, 200, 110, 0.7),
    inset 0 1px 0 rgba(255, 250, 225, 0.8); }
}
.pg.land .menu-btn.pg-play::after { content: ''; position: absolute; top: 0; bottom: 0;
  left: -60%; width: 45%; pointer-events: none; transform: skewX(-20deg);
  background: linear-gradient(90deg, rgba(255, 255, 255, 0) 0%, rgba(255, 255, 255, 0.65) 50%,
    rgba(255, 255, 255, 0) 100%);
  animation: land-try-shine 3.2s ease-in-out 1s infinite; }
@keyframes land-try-shine { 0% { left: -60%; } 45%, 100% { left: 130%; } }
/* Someone is on right now: a green light that breathes, and one line,
   under the button. */
.pg.land .pg-presence { display: inline-flex; align-items: center; gap: 10px; margin: 6px 0 0;
  color: #bff0cf; font-size: clamp(13px, 1.2vw, 15.5px); font-weight: 500; line-height: 1.35;
  text-shadow: 0 2px 10px rgba(0, 0, 0, 0.85); }
.pg.land .pg-presence i { flex: none; width: 9px; height: 9px; border-radius: 50%;
  background: #5fe08a; box-shadow: 0 0 0 0 rgba(95, 224, 138, 0.6);
  animation: land-presence 1.8s ease-out infinite; }
@keyframes land-presence {
  0% { box-shadow: 0 0 0 0 rgba(95, 224, 138, 0.6); }
  100% { box-shadow: 0 0 0 9px rgba(95, 224, 138, 0); }
}
/* An author display rule beats the browser's own [hidden], so the line says
   it again: without this an empty green light stood under the button
   whenever nobody was on. */
.pg.land .pg-presence[hidden] { display: none; }

/* The own panel (ui/own_panel_view.ts), a band at the hero's foot: who the
   visitor is in the game, from the first page. The mark and the name at the
   left, the three tiles in a row beside them with a rule between, the next
   thing within reach under both. It holds its height from the first frame,
   unseen until the landing's answer comes, so nothing under it moves. */
.pg-ownbar { display: flex; justify-content: center; min-height: 128px;
  padding: 14px var(--pad); background: rgba(10, 14, 23, 0.9);
  border-top: 1px solid var(--hair); border-bottom: 1px solid var(--hair); }
.pg-ownbar:empty { display: none; }
.pg.land .pg-ownbar > .own { flex-direction: row; flex-wrap: wrap; align-items: center;
  gap: 8px 0; width: 100%; max-width: 1180px; margin: 0; }
.pg.land .pg-ownbar > .own.own-wait { visibility: hidden; }
.pg.land .pg-ownbar .own-who { flex: 1.3 1 300px; align-items: center; padding-right: 24px; }
.pg.land .pg-ownbar .own-tiles { flex: 2 1 420px; gap: 0; margin: 0; }
.pg.land .pg-ownbar .own-tile { padding: 2px clamp(10px, 2vw, 28px); border: 0;
  border-left: 1px solid var(--hair); border-radius: 0; background: none; }
.pg.land .pg-ownbar .own p.own-next { flex-basis: 100%; margin: 0; text-align: center;
  font-size: 13px; }
.pg.land .pg-ownbar .own-edit .menu-btn.own-save { flex: none; width: auto; margin: 0;
  min-height: 36px; padding: 0 16px; font-size: 13px; }

/* A band, its heading and what stands beside the heading. */
.pg-sec { position: relative; padding: clamp(44px, 7vw, 92px) var(--pad); background: #0a0e17; }
.pg-sec.alt { background: #070b14; }
.pg-sec-head { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 10px 40px;
  margin: 0 0 clamp(20px, 3vw, 36px); }
.pg-h2 { margin: 0; font-family: Cinzel, Georgia, serif; font-weight: 700;
  font-size: clamp(28px, 4vw, 58px); line-height: 1.04; letter-spacing: 0.5px; color: #f6ecd0; }
.pg-sec-head > p { margin: 0 0 6px; max-width: 52ch; font-size: clamp(14px, 1.3vw, 18px);
  line-height: 1.5; color: #b6c0d4; }
.pg-sec-head > .pg-ghost { margin-left: auto; }
/* The quiet button: a gold edge, for what opens something without playing. */
.pg-ghost { display: inline-flex; align-items: center; justify-content: center; min-height: 46px;
  padding: 0 22px; border-radius: 4px; border: 1px solid #d9b45a; background: none;
  color: #f1e3b8; font: inherit; font-size: 13px; font-weight: 800; letter-spacing: 1.4px;
  text-transform: uppercase; cursor: pointer; transition: background 0.15s ease; }
.pg-ghost:hover, .pg-ghost:focus-visible { background: rgba(217, 180, 90, 0.14); outline: none; }

.pg-way-week-faces img { width: 22px; height: 22px; border-radius: 50%; object-fit: cover;
  object-position: 50% 18%; border: 1px solid #8a7433; background: #0a1120; margin-left: -6px; }
.pg-way-week-faces img:first-child { margin-left: 0; }
.pg-way-live i { flex: none; width: 7px; height: 7px; border-radius: 50%; background: #5fe08a;
  box-shadow: 0 0 6px rgba(95, 224, 138, 0.7); }
/* Under the rows, a lobby's code typed by hand (ADR 0036): not inside a row,
   since a row is a button. The field is 16 px, so a phone does not zoom the
   page when it takes the focus. */
.pg-code { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px;
  margin: 0; padding: 18px 16px 0; }
.pg-code-label { font-size: 14px; font-weight: 700; color: #d3dbea; }
.pg .pg-code .menu-input.pg-code-field { flex: 1 1 120px; width: auto; min-width: 0; margin: 0;
  height: 44px; padding: 0 12px; font-size: 16px; letter-spacing: 2px; text-transform: uppercase;
  border-radius: 4px; }
.pg.land .pg-code .menu-btn.pg-code-go { flex: none; width: auto; margin: 0; min-height: 44px;
  padding: 0 20px; border-radius: 4px; font-size: 13px; }
.pg.land .pg-code p.pg-code-said { flex-basis: 100%; margin: 0; font-size: 12.5px;
  line-height: 1.35; color: #f5a3a3; }
.pg.land .pg-code p.pg-code-said:empty { display: none; }
/* The news, newest first (ui/news.ts): a screenshot, the day and the title,
   three across. Each opens the section over the landing. */
.pg-news-grid { display: grid; gap: clamp(16px, 2vw, 28px);
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); }
.pg.land .pg-news { display: flex; flex-direction: column; width: 100%; margin: 0; padding: 0;
  border: 0; border-radius: 4px; overflow: hidden; background: #111a2b; color: inherit;
  font: inherit; text-align: left; cursor: pointer; }
.pg-news-art { display: block; overflow: hidden; aspect-ratio: 16 / 9; background: #0a1120; }
.pg-news-art img { display: block; width: 100%; height: 100%; object-fit: contain; }
.pg-news-art.plain { display: flex; align-items: center; padding: clamp(16px, 2vw, 28px);
  border-left: 3px solid #d9b45a; background: linear-gradient(135deg, #16213a 0%, #0b1120 100%);
  font-size: clamp(14px, 1.15vw, 16.5px); line-height: 1.5; color: #c9d6ea; }
.pg.land .pg-news:hover, .pg.land .pg-news:focus-visible { background: #192942; }
.pg-news-words { display: flex; flex-direction: column; gap: 6px; min-width: 0;
  padding: 18px 20px 22px; }
.pg-news-words small { font-size: 13px; color: #c9a85a; }
.pg-news-words b { font-family: Cinzel, Georgia, serif; font-size: clamp(16px, 1.4vw, 20px);
  font-weight: 700; line-height: 1.25; color: #f6ecd0; }
.pg-news-host { position: fixed; inset: 0; z-index: 40; }
/* While the news is open over it, the landing does not scroll: its own
   scrollbar would stand over the news's at the right edge and scroll the
   page behind. Its place is kept for when the news closes. */
.pg.land.pg-news-open { overflow-y: hidden; }

/* The ladder of every human (ui/landing_ladder.ts), a band of its own: the
   heading, the count and the button at the left, the names at the right in
   a box that scrolls. Stacked on a narrow screen, in the order it is
   drawn: heading, count, names, button. */
.pg.land .pg-ladder { display: grid; align-items: start; width: auto; margin: 0;
  padding: clamp(44px, 7vw, 92px) var(--pad); border: 0; border-radius: 0; box-shadow: none;
  background: #070b14; column-gap: clamp(32px, 7vw, 140px); row-gap: 16px;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.3fr); grid-template-rows: auto auto auto 1fr; }
.pg.land .pg-ladder[hidden] { display: none; }
.pg.land .pg-ladder h2 { font-weight: 700; font-size: clamp(28px, 4vw, 58px); line-height: 1.04;
  letter-spacing: 0.5px; text-transform: none; color: #f6ecd0; }
.pg.land .pg-ladder .pg-ladder-lead { margin: 0; max-width: 46ch;
  font-size: clamp(14px, 1.4vw, 19px); line-height: 1.5; color: #b6c0d4; }
.pg.land .pg-ladder .pg-ladder-join { grid-column: 1; grid-row: 3; margin: 6px 0 0; }
.pg.land .pg-ladder .pg-ladder-join .menu-btn { min-height: 52px; padding: 0 28px;
  border-radius: 4px; border: 0; background: #d9b45a; color: #14100a; font-size: 14px;
  font-weight: 800; letter-spacing: 1.4px; text-transform: uppercase; text-shadow: none; }
.pg.land .pg-ladder .pg-ladder-join .menu-btn:hover { background: #f0d27e; }
.pg.land .pg-ladder ol { grid-column: 2; grid-row: 1 / 5; margin: 0; max-height: 492px;
  border-bottom: 1px solid var(--hair); }
.pg.land .pg-ladder li { grid-template-columns: 52px minmax(0, 1fr) auto; padding: 11px 0;
  font-size: 16px; border-top: 1px solid var(--hair); }
.pg.land .pg-ladder .pg-ladder-rank { font-family: Cinzel, Georgia, serif; color: #d9b45a; }
@media (max-width: 900px) {
  .pg.land .pg-ladder { grid-template-columns: minmax(0, 1fr); grid-template-rows: none; }
  .pg.land .pg-ladder ol, .pg.land .pg-ladder .pg-ladder-join { grid-column: 1; grid-row: auto; }
  .pg.land .pg-ladder ol { max-height: 348px; }
  .pg.land .pg-ladder li { padding: 8px 0; font-size: 14.5px; }
}

/* The account: the form at the left, and at the right the three paintings
   of what it opens, the same the home stands at full height, upright and
   edge to edge. Not buttons: all three are account features (ADR 0006), so
   the form beside them is the thing to press. */
.pg.land .pg-card.gold { display: flex; flex-direction: row; flex-wrap: wrap;
  align-items: stretch; padding: 0;
  border: 0; border-radius: 0; box-shadow: none; backdrop-filter: none; background: #0a0e17; }
/* An account reading the landing has no card to be offered. */
.pg.land .pg-card.gold[hidden] { display: none; }
.pg-acct { flex: 1 1 380px; min-width: 0; display: flex; flex-direction: column;
  justify-content: center; padding: clamp(36px, 5vw, 72px) var(--pad); }
.pg.land .pg-card.gold .pg-acct > h2 { margin: 0 0 10px; font-weight: 700;
  font-size: clamp(26px, 3vw, 42px); line-height: 1.08; letter-spacing: 0.5px;
  text-transform: none; color: #f6ecd0; }
.pg.land .pg-card.gold .pg-acct > p { margin: 0 0 18px; max-width: 48ch; font-size: 15.5px;
  line-height: 1.5; color: #b6c0d4; }
.pg-opens-form { display: flex; flex-direction: column; max-width: 460px; }
.pg-opens { flex: 2 1 520px; min-width: 0; display: flex; }
.pg-mode { position: relative; flex: 1 1 0; min-width: 0; overflow: hidden; background: #0a1120;
  display: flex; align-items: flex-end; min-height: clamp(260px, 36vw, 480px);
  transition: filter 0.4s ease; }
.pg-mode:hover { filter: brightness(1.12); }
/* The paintings are composed upright, which is why they can fill a tall
   column edge to edge. The subject sits high in each, so the crop favours
   the top and leaves the foot scrim room to sit on sky rather than a face. */
.pg-mode img { position: absolute; inset: 0; width: 100%; height: 100%;
  object-fit: cover; object-position: 50% 32%;
  transition: transform 1.4s cubic-bezier(0.2, 0.7, 0.2, 1); }
.pg-mode:hover img { transform: scale(1.05); }
.pg-mode-body { position: relative; width: 100%; padding: 70px clamp(10px, 1.6vw, 24px) 22px;
  background: linear-gradient(180deg, rgba(7, 11, 20, 0) 0%, rgba(7, 11, 20, 0.82) 52%,
    rgba(7, 11, 20, 0.96) 100%); }
.pg-mode h3 { margin: 0; font-family: Cinzel, Georgia, serif; font-weight: 700;
  font-size: clamp(15px, 1.9vw, 26px); line-height: 1.1; color: #f6ecd0; }
.pg-mode p { margin: 4px 0 0; font-size: clamp(12px, 1.1vw, 16px); line-height: 1.35;
  color: #d3dbea; }

/* The contribution band, the one section that is not about playing: the
   case and the repository at the left, three ways in beside it with a rule
   between them and no box. */
.pg-give { display: flex; flex-wrap: wrap; gap: 36px 0; text-align: left;
  padding: clamp(44px, 7vw, 88px) var(--pad); background: #070b14; }
.pg-give-lead { flex: 1.1 1 340px; min-width: 0; display: flex; flex-direction: column;
  align-items: flex-start; gap: 16px; padding-right: clamp(0px, 3vw, 40px); }
.pg-give h2 { margin: 0; font-family: Cinzel, Georgia, serif; font-weight: 700;
  font-size: clamp(26px, 3vw, 42px); line-height: 1.08; letter-spacing: 0.5px; color: #f6ecd0; }
.pg-give-lead > p { margin: 0; max-width: 56ch; font-size: 15.5px; line-height: 1.6;
  color: #b6c0d4; }
.pg-give-lead > p.pg-give-donate { font-size: 14.5px; }
.pg-give-donate a { margin-left: 6px; color: #d9b45a; font-weight: 700; text-decoration: underline;
  text-underline-offset: 4px; white-space: nowrap; }
.pg-give-donate a:hover { color: #f6ecd0; }
.pg-give-row { flex: 2 1 560px; min-width: 0; display: flex; flex-wrap: wrap; gap: 28px 0; }
.pg-give-way { flex: 1 1 220px; min-width: 0; display: flex; flex-direction: column;
  padding: 4px clamp(16px, 2vw, 28px); border-left: 1px solid var(--hair); }
.pg-give-way h3 { margin: 0; font-family: Cinzel, Georgia, serif; font-weight: 700;
  font-size: 19px; color: #f6ecd0; }
.pg-give-way p { margin: 8px 0 16px; font-size: 14.5px; line-height: 1.5; color: #b6c0d4; }
/* The link sits at the foot of every column whatever the line above it
   runs to, so the three read as one row rather than three heights. */
.pg-give-way a { margin-top: auto; align-self: flex-start; color: #d9b45a; font-size: 14.5px;
  font-weight: 600; text-decoration: underline; text-underline-offset: 4px;
  text-decoration-thickness: 1px; }
.pg-give-way a:hover { color: #f6ecd0; }

/* The foot: the three links the bar leaves out on a narrow screen. */
.pg-foot { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 28px;
  padding: 24px var(--pad); background: #0a0e17; border-top: 1px solid var(--hair);
  font-size: 13.5px; color: #93a0b8; }
.pg-foot-links { display: flex; gap: 28px; margin-left: auto; }
.pg-foot a { color: #b6c0d4; text-decoration: underline; text-underline-offset: 3px; }
.pg-foot a:hover { color: #f6ecd0; }

/* The invitation keeps the page's two edges. */
.pg.land .pg-invite { width: calc(100% - 2 * var(--pad)); }

/* A screen with little height, a phone held sideways above all: the lockup
   beside the copy, the ranked line left out, so the gold button keeps the
   first screen. */
@media (max-height: 560px) {
  .pg.land .pg-bar { min-height: 48px; }
  .pg.land .pg-hero { flex-direction: row; text-align: left; min-height: 0; gap: 22px;
    padding-top: 12px; padding-bottom: 14px; }
  .pg.land .pg-lockup { width: 104px; }
  .pg.land .pg-hero-copy { align-items: flex-start; gap: 6px; }
  .pg.land .pg-ranked { display: none; }
  .pg.land .menu-btn.pg-play { min-height: 48px; margin-top: 4px; }
  .pg-ownbar { min-height: 0; padding-top: 8px; padding-bottom: 8px; }
}
/* A phone held upright: the button takes the column's width. */
@media (max-width: 560px) {
  .pg.land .pg-lockup { width: 170px; }
  .pg.land .menu-btn.pg-play { width: 100%; padding: 0 12px; letter-spacing: 0.8px; }
  .pg-mode { min-height: 220px; }
}

@keyframes land-rise {
  from { opacity: 0; transform: translateY(22px); }
  to { opacity: 1; transform: translateY(0); }
}
.pg.land .menu-btn.pg-play { animation: land-rise 0.8s cubic-bezier(0.2, 0.7, 0.2, 1) 0.6s backwards; }
/* Below the fold: hidden until scrolled to (ui/landing_reveal.ts), then
   the band rises and its three columns follow it one at a time. */
.land-reveal { opacity: 0; transform: translateY(26px);
  transition: opacity 0.9s ease, transform 0.9s cubic-bezier(0.2, 0.7, 0.2, 1); }
.land-reveal.in { opacity: 1; transform: translateY(0); }
.pg-give .pg-give-way { opacity: 0; }
.pg-give.in .pg-give-way { animation: land-rise 0.8s cubic-bezier(0.2, 0.7, 0.2, 1) backwards;
  opacity: 1; }
.pg-give.in .pg-give-way:nth-child(1) { animation-delay: 0.15s; }
.pg-give.in .pg-give-way:nth-child(2) { animation-delay: 0.3s; }
.pg-give.in .pg-give-way:nth-child(3) { animation-delay: 0.45s; }
/* Someone who asked for less motion gets the page at rest, with
   everything visible: an entrance that never plays must not leave its
   subject hidden. */
@media (prefers-reduced-motion: reduce) {
  .pg.land *, .pg.land *::before, .pg.land *::after {
    animation: none !important; transition: none !important; }
  .pg.land .menu-btn.pg-play::after { display: none; }
  .land-reveal, .pg-give .pg-give-way { opacity: 1; transform: none; }
}
`;

let cssInstalled = false;
function ensureCss(): void {
  if (cssInstalled) return;
  cssInstalled = true;
  // These screens use .menu-btn and .menu-input without opening a card.
  ensureMenuCss();
  ensurePageCss();
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
}

export type LandingResult =
  // Signed in: everything the server allows is now reachable. join: the
  // invite code still to honour on the other side of the sign-in (ADR
  // 0036), null when there is none or the invitation was turned down.
  | { kind: 'account'; account: AuthedAccount; join: string | null }
  // Chose a match as a Guest (ADR 0024), on the ladder from its first
  // points (ADR 0027): the battle royale on one of its rule sets (ADR
  // 0031), or the 5v5's public queue.
  | { kind: 'guest'; play: LandingPlay };

// `discordResult` is what a round trip through Discord came back with, if
// this load came from one; the credential panel is the only thing on this
// page that has anything to say about it (ADR 0009). `invite` is the code
// of an invite link this load came from, for the invitation (ADR 0036).
export async function showLanding(
  container: HTMLElement,
  discordResult: DiscordResult | null = null,
  invite: string | null = null,
): Promise<LandingResult> {
  ensureCss();
  // The landing's one request (src/net/landing.ts), asked once as the page
  // opens: it hands the visitor its Guest and answers the ladder, the own
  // panel and the week, and each part reads the same answer.
  // An invite link's code rides it, for the invitation's answer (ADR 0036).
  const pagePromise = loadLanding(undefined, invite);
  const compareScores =
    import.meta.env.DEV && new URLSearchParams(location.search).has('landing-preview');
  return new Promise((resolve) => {
    const { root, inner, bar, hero } = buildPage('land', true);
    const stopEmbers = mountEmbers(hero);
    let stopReveal = (): void => {};
    container.appendChild(root);

    let leaving = false;
    const finish = (result: LandingResult): void => {
      if (leaving) return;
      leaving = true;
      const leave = (): void => {
        stopReveal();
        stopEmbers();
        root.remove();
        resolve(result);
      };
      // A Guest's match asks for its Guest (POST /api/guest) with the
      // cookie the landing's request set, so the match and the own panel
      // are the same Guest: Play waits for that answer, a moment at most.
      if (result.kind === 'guest') void untilLanded(pagePromise).then(leave);
      else leave();
    };
    const play = (door: LandingDoor): void => finish({ kind: door.kind, play: door.play });
    const scrollTo = (target: HTMLElement): void => {
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      target.scrollIntoView({ block: 'start', behavior: reduced ? 'instant' : 'smooth' });
    };
    // What a painting or an emblem stands beside says which it is.
    const picture = (src: string): HTMLImageElement => {
      const img = el('img', '');
      img.src = src;
      img.alt = '';
      img.loading = 'lazy';
      img.decoding = 'async';
      return img;
    };

    hero.setAttribute(
      'aria-description',
      'A MOBA in a browser tab: a fifty-champion battle royale on a small planet, ' +
        'and the classic 5v5. Nothing to install.',
    );
    const { playBtn, royale } = heroButtons(play);
    // Someone playing right now, under the button (ui/landing_presence.ts),
    // and the Thornfray's count on its own way in, from the same read.
    const thornfrayLive = el('span', 'pg-way-live');
    thornfrayLive.append(el('i', ''), el('span', ''));
    thornfrayLive.hidden = true;
    const presence = el('div', 'pg-presence');
    presence.append(el('i', ''), el('span', ''));
    mountPresence(presence, thornfrayLive, compactPresence);

    // The own panel, a band at the hero's foot (ui/own_panel_view.ts): who
    // the visitor is in the game from the first page. It holds its height
    // from the first frame and shows when the landing's answer comes, so
    // nothing under it moves; with no answer the band goes.
    const ownBar = el('div', 'pg-ownbar');
    const ownHost = el('div', 'own own-wait');
    ownBar.appendChild(ownHost);
    inner.appendChild(ownBar);
    inner.append(progressPanel(pagePromise));

    const waysSec = el('section', 'pg-sec pg-ways-sec');
    const waysHead = el('div', 'pg-sec-head');
    waysHead.appendChild(el('h2', 'pg-h2 pg-ways-label', WAYS_LABEL));
    const classicWeek = el('span', 'pg-way-week');
    classicWeek.hidden = true;
    // A code typed by hand joins its lobby as a Guest.
    const codeLine = el('form', 'pg-code');
    codeLine.noValidate = true;
    const codeField = el('input', 'menu-input pg-code-field');
    codeField.id = 'pg-code-field';
    codeField.type = 'text';
    codeField.maxLength = CODE_MAX;
    codeField.autocomplete = 'off';
    codeField.setAttribute('autocapitalize', 'characters');
    codeField.spellcheck = false;
    codeField.enterKeyHint = 'go';
    const codeLabel = el('label', 'pg-code-label', CODE_PROMPT);
    codeLabel.htmlFor = codeField.id;
    const codeGo = el('button', 'menu-btn pg-code-go', CODE_JOIN);
    codeGo.type = 'submit';
    const codeSaid = el('p', 'pg-code-said');
    codeSaid.setAttribute('role', 'status');
    codeLine.append(codeLabel, codeField, codeGo, codeSaid);
    codeLine.addEventListener('submit', (e) => {
      e.preventDefault();
      const to = codePlay(codeField.value);
      codeSaid.textContent = to ? '' : CODE_WRONG;
      if (to) finish({ kind: 'guest', play: to });
    });
    codeField.placeholder = 'Lobby code';
    waysSec.append(waysHead, mapChoices(play, classicWeek, thornfrayLive, codeLine));
    inner.appendChild(waysSec);
    const champsSec = championGuide();
    inner.appendChild(champsSec);

    // --- the news ---
    // The newest news, three across (CONTEXT.md: News): a site whose last
    // word is from yesterday reads inhabited before anything is clicked.
    // Each opens the section over the landing, with the nav told, so Back
    // closes it the way it closes a drawer.
    const showNews = (initial?: NewsEntry): void => {
      const host = el('div', 'pg-news-host');
      root.appendChild(host);
      root.classList.add('pg-news-open');
      const stop = openNews(host, {
        initial,
        onLink: () => {
          remove();
          frame.closed();
          scrollTo(waysSec);
        },
        onClosed: () => {
          host.remove();
          root.classList.remove('pg-news-open');
          frame.closed();
        },
      });
      const remove = (): void => {
        stop();
        host.remove();
        root.classList.remove('pg-news-open');
      };
      const frame = appNav().push('news', remove);
    };
    const now = Date.now();
    const latest = orderNews(allNews(), now).slice(0, NEWS_SHOWN);
    const newsSec = el('section', 'pg-sec pg-news-sec');
    if (latest.length > 0) {
      const newsHead = el('div', 'pg-sec-head');
      const allBtn = el('button', 'pg-ghost', 'All news');
      allBtn.type = 'button';
      allBtn.addEventListener('click', () => showNews());
      newsHead.append(el('h2', 'pg-h2', 'News'), allBtn);
      const grid = el('div', 'pg-news-grid');
      for (const entry of latest) {
        const card = el('button', 'pg-news');
        card.type = 'button';
        // A news with no picture of its own opens on its first words, in
        // the room a picture would take.
        const own = entry.image ? newsImageUrl(entry.image) : null;
        const art = el('span', `pg-news-art${own ? '' : ' plain'}`);
        if (own) art.appendChild(picture(own));
        else art.textContent = newsTeaser(entry.body[0] ?? '');
        const words = el('span', 'pg-news-words');
        const when =
          entry.at !== undefined && isPinned(entry, now)
            ? countdownText(entry.at, now)
            : dayText(entry.day);
        words.append(el('small', '', when), el('b', '', entry.title));
        card.append(art, words);
        card.addEventListener('click', () => showNews(entry));
        grid.appendChild(card);
      }
      newsSec.append(newsHead, grid);
      inner.appendChild(newsSec);
    }

    const ladder = el('section', 'pg-ladder');
    inner.appendChild(ladder);
    const joinClassic = () => play(door('classic'));
    if (compareScores) previewLadder(ladder, pagePromise, joinClassic);
    else mountLandingLadder(ladder, pagePromise, joinClassic);

    // --- the account ---
    // The band is the account, the paintings in it are what the account
    // opens, and nothing explains what a bot or a forge is. The paintings
    // do that, and the page is not a manual.
    const online = el('section', 'pg-card gold');
    const acct = el('div', 'pg-acct');
    // Its words follow who reads it (ui/landing_modes.ts accountCardWords):
    // the plain offer until the answer comes, the account as keeping what
    // a Guest holds once it holds something, and no band for an account.
    const onlineTitle = el('h2', '');
    const onlineLine = el('p', '');
    const toSign = el('button', 'pg-bar-sign', 'Sign in');
    toSign.type = 'button';
    let accountOffer = accountCardWords(null);
    let formMode: 'login' | 'register' | 'forgot' = 'login';
    const sayAccount = (words: ReturnType<typeof accountCardWords>): void => {
      accountOffer = words;
      online.hidden = words === null;
      toSign.hidden = words === null;
      if (!words) return;
      onlineTitle.textContent =
        formMode === 'login' ? 'Sign in' : formMode === 'forgot' ? 'Reset password' : words.title;
      onlineLine.textContent =
        formMode === 'login'
          ? 'Pick up where you left off.'
          : formMode === 'forgot'
            ? 'Enter the email linked to your account.'
            : words.line;
    };
    sayAccount(accountCardWords(null));
    // Show the account features beside the form.
    const opens = el('div', 'pg-opens');
    for (const mode of LANDING_MODES) {
      const body = el('div', 'pg-mode-body');
      body.append(el('h3', '', mode.title), el('p', '', mode.call));
      const item = el('article', 'pg-mode');
      // The title says which mode this is, so the painting is decoration.
      item.append(picture(mode.art), body);
      opens.appendChild(item);
    }
    const formPanel = el('div', 'pg-opens-form');
    // Filled by the form: the own panel's Keep it on every device opens its
    // register tab with the Guest's name in it.
    const authControl: AuthFormControl = { register: () => {}, signIn: () => {} };
    // The invitation's code a sign-in still owes (ui/invite_card.ts): the
    // account goes into that lobby on the other side. Discord's round trip
    // leaves the page, so the code is put down first and picked up at boot.
    let card: InviteCard | null = null;
    const pendingJoin = (): string | null => card?.pending() ?? null;
    const onDeparture = (): void => {
      const code = pendingJoin();
      if (code) rememberPendingJoin(tabStore(), code, Date.now());
    };
    formPanel.appendChild(
      buildAuthForm(
        (account) => finish({ kind: 'account', account, join: pendingJoin() }),
        discordResult,
        'login',
        authControl,
        onDeparture,
        (mode) => {
          formMode = mode;
          sayAccount(accountOffer);
        },
      ),
    );
    acct.append(onlineTitle, onlineLine, formPanel);
    online.append(acct, opens);
    inner.appendChild(online);

    // --- and the thing the genre does not offer ---
    const give = el('section', 'pg-give');
    const giveLead = el('div', 'pg-give-lead');
    giveLead.append(
      el('h2', '', CONTRIBUTE_TITLE),
      el('p', '', CONTRIBUTE_LEAD),
      buildRepoLink('Open the repository'),
    );
    const donate = el('p', 'pg-give-donate', DONATE_LINE);
    donate.appendChild(navLink(DONATE_CTA, DONATE));
    giveLead.appendChild(donate);
    const giveRow = el('div', 'pg-give-row');
    for (const way of CONTRIBUTE_WAYS) {
      const column = el('article', 'pg-give-way');
      const link = el('a', '', way.cta) as HTMLAnchorElement;
      link.href = way.href;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      column.append(el('h3', '', way.title), el('p', '', way.line), link);
      giveRow.appendChild(column);
    }
    give.append(giveLead, giveRow);
    inner.appendChild(give);

    // --- the foot ---
    // Quiet, but on the page a first-time visitor actually reads: a site
    // that counts anything owes them somewhere to look.
    const foot = el('footer', 'pg-foot');
    const footLinks = el('span', 'pg-foot-links');
    footLinks.append(
      navLink('Discord', DISCORD),
      navLink('GitHub', REPO),
      navLink(DONATE_CTA, DONATE),
      navLink('Privacy', PRIVACY),
    );
    foot.append(el('span', '', 'Claude of Legends, open source under the MIT licence'), footLinks);
    inner.appendChild(foot);

    // --- the bar: the same one the home wears, with the little it needs ---
    const sections = new Map<HTMLButtonElement, HTMLElement>();
    const barLink = (text: string, target: HTMLElement): void => {
      const b = el('button', '', text);
      b.type = 'button';
      b.addEventListener('click', () => scrollTo(target));
      bar.links.appendChild(b);
      sections.set(b, target);
    };
    barLink('Home', hero);
    barLink('Game modes', waysSec);
    barLink('Champions', champsSec);
    if (latest.length > 0) barLink('News', newsSec);
    barLink('Ladder', ladder);
    // Being open is the thing this game has that the genre does not.
    barLink('Contribute', give);
    const outward = (text: string, href: string, leaves: string): void => {
      const a = navLink(text, href);
      a.className = leaves;
      bar.right.appendChild(a);
    };
    outward('Discord', DISCORD, 'pg-bar-mid');
    // The repository, a word like the others: the gold starred pill it was
    // asked for a star nobody gave (the maintainer, 2026-10-02).
    outward('GitHub', REPO, 'pg-bar-mid');
    outward(DONATE_CTA, DONATE, 'pg-bar-near');
    outward('Privacy', PRIVACY, 'pg-bar-far');
    // The form is five bands down: the bar takes a returning account to it.
    toSign.addEventListener('click', () => {
      scrollTo(online);
      authControl.signIn();
    });
    // The match from any band: the bar's own way in, small beside the
    // hero's gold button and never next to it.
    const barPlay = el('button', 'pg-bar-play', 'Play now');
    barPlay.type = 'button';
    barPlay.addEventListener('click', () => scrollTo(waysSec));
    bar.right.append(toSign, barPlay);
    mountHero({
      compareScores,
      root,
      hero,
      bar,
      sections,
      playBtn,
      presence,
      toSign,
      royale,
      onDeparture,
    });

    // The invitation (ui/invite_card.ts, ADR 0036): a band under the bar,
    // before the hero, the first thing read on a page an invite link
    // opened. While it can be taken it breathes the gold the play button
    // wears otherwise.
    let panel: OwnPanel | null = null;
    if (invite) {
      const band = el('section', 'pg-invite');
      inner.insertBefore(band, hero);
      card = mountInviteCard(band, invite, pagePromise, {
        onJoin: (code) => finish({ kind: 'guest', play: { to: 'lobby', code } }),
        onOpenOwn: () => finish({ kind: 'guest', play: { to: 'lobby' } }),
        onSignIn: () => {
          scrollTo(online);
          authControl.signIn();
        },
        onRegister: (name) => {
          scrollTo(online);
          authControl.register(name);
        },
        onRenamed: (name) => {
          panel?.renamed(name);
          markOwnRow(ladder, name);
          if (panel) sayAccount(accountCardWords(panel.own()));
        },
        onBreathe: (on) => playBtn.classList.toggle('glow', !on),
      });
    }
    void pagePromise.then((page) => {
      const week = page?.week ?? null;
      const said = week ? weekLine(week, Date.now()) : '';
      if (week && said) {
        const faces = el('span', 'pg-way-week-faces');
        for (const id of week.rotation) {
          const face = el('img', '');
          face.alt = '';
          face.decoding = 'async';
          setPortrait(face, id, 0x6b5a2e);
          faces.appendChild(face);
        }
        classicWeek.title = said;
        classicWeek.setAttribute('aria-label', said);
        classicWeek.replaceChildren(faces, el('span', 'pg-way-week-text', 'Free this week'));
        classicWeek.hidden = false;
      }
    });
    void pagePromise.then((page) => {
      const own = page?.own ?? null;
      if (!own || !ownHost.isConnected) {
        ownHost.remove();
        return;
      }
      // The browser's copy of the line's total, which the end card's level
      // climbs from (ui/royale_goal.ts).
      updateSettings({ royaleGoal: own.points });
      sayAccount(accountCardWords(own));
      const mounted = mountOwnPanel(ownHost, own, {
        localRank: compareScores,
        // Offered, never demanded: the account band, on its register tab,
        // with the name the Guest stands under.
        onKeep: (name) => {
          scrollTo(online);
          authControl.register(name);
        },
        onRenamed: (name) => {
          markOwnRow(ladder, name);
          sayAccount(accountCardWords(mounted.own()));
          card?.renamed(name);
        },
        // The session is there: the boot finds it and opens the home.
        onHome: () => window.location.reload(),
      });
      panel = mounted;
      ownHost.classList.remove('own-wait');
      root.classList.add('own-on');
    });

    // A screen down, so it arrives when scrolled to rather than unseen.
    stopReveal = revealOnScroll(root, [give]);
  });
}
