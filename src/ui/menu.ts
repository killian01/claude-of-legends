// The transient pre-game screens: queue, private lobby, champion select and
// notices. Pure DOM, callback-driven; the entry point owns the flow.
//
// Each is a card that interrupts, which is why they are cards. The two
// screens you actually land on and read (the landing page and the
// signed-in home) are full pages instead, over in ui/page.ts.

import './site.css';
import { requestGameFullscreen } from '../game/fullscreen';
import { inviteUrl } from '../game/invite';
import { modelsAfterMap } from '../game/model_grace';
import { appNav } from '../game/nav';
import {
  PRACTICE_BOTS,
  PRACTICE_BOTS_LABEL,
  type PracticeBots,
  practiceBotsHint,
  practiceBotsTitle,
  practiceLaneNote,
} from '../game/practice_bots';
import { getSettings } from '../game/settings';
import { prefetchStarOrchard } from '../game/star_orchard';
import { applyUiScale, effectiveUiScale } from '../game/ui_scale';
import { takeWear } from '../game/wear_next';
import { fetchProgress, type Progress } from '../net/progress';
import type { SelectClaim, SelectPlayer } from '../net/protocol';
import { preloadChampionAssets } from '../render/champions';
import { CHAMPION_LIST, CHAMPIONS, type ChampionRole } from '../sim/content/champions';
import { SIGIL_LIST } from '../sim/content/sigils';
import type { ForgedChampionDef } from '../sim/forge/forged_def';
import { resolveForgedChampion } from '../sim/forge/resolve';
import type { LanePreference, PlaybookDef } from '../sim/playbook/types';
import type { AbilityKey, TeamId } from '../sim/types';
import { ROLE_COLORS, setPortrait } from './champion_art';
import {
  type CollectionState,
  matchesAway,
  playable,
  standingLine,
  standingOf,
} from './collection';
import { describeAbility, describeSigil } from './describe';
import { skinToPlay } from './earned_pick';
import { friendPanel } from './friends';
import { startBackdrop } from './home_backdrop';
import { type SaveOutcome, saveName } from './ladder_box';
import {
  botLane,
  chooseLane,
  claimsBeside,
  forestWarning,
  LANE_CHOICES,
  type LaneChoice,
  laneBoard,
  laneFull,
  laneTitle,
  laneWords,
  onChampion,
  preselect,
  reconcile,
  stillChoosing,
} from './lane_select';
import {
  canStart,
  LOBBY_CHANGE,
  LOBBY_NOTICE_MS,
  LOBBY_REJOIN,
  LOBBY_REMOVE,
  type LobbyMsg,
  type LobbyRow,
  lobbyHint,
  lobbyNameValue,
  lobbyRows,
  lobbyStatus,
  partyFits,
  seatedOn,
} from './lobby_view';
import { showPickRanks } from './match_honors';
import {
  nameShapeError,
  OWN_CANCEL,
  OWN_CHANGE_LABEL,
  OWN_FIELD_HINT,
  OWN_FIELD_LABEL,
  OWN_SAVE,
} from './own_panel';
import { pickPreview } from './pick_preview';
import { NAME_FIELD_MAX } from './points_text';
import { queueText } from './queue_text';
import { paintSkinRow } from './skin_row';
import { TEAM_TINT, teamClass } from './team_look';
import { attachTooltip, hideTooltip } from './tooltips';

const CSS = `
.menu, .menu * { box-sizing: border-box; }
.menu {
  position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
  background: radial-gradient(ellipse at center, #1c2c4a 0%, #0a1120 75%);
  font-family: system-ui, sans-serif; color: #c9d9ee; z-index: 10;
}
/* A loading card kept over the match until its first picture. */
.menu.menu-over { z-index: 50; }

@keyframes menu-card-in {
  from { opacity: 0; transform: translateY(14px); }
  to { opacity: 1; transform: translateY(0); }
}
.menu-card {
  position: relative; z-index: 1;
  background: rgba(9, 14, 26, 0.95); border: 1px solid #2e4468; border-radius: 12px;
  padding: 26px 30px; width: 460px; max-width: 92vw; max-height: 90vh; overflow-y: auto;
  animation: menu-card-in 0.45s ease-out;
}
.menu-title { font-size: 26px; font-weight: 800; letter-spacing: 1px; margin: 0 0 2px; }
.menu-sub { font-size: 12px; color: #7e93b2; margin: 0 0 16px; }
.menu-showcase-canvas { position: absolute; inset: 0; display: block; }
/* Gold marks the one primary action on a screen. Scoped, because .primary
   on its own is the plain blue below; both hosts have to be named or the
   full-page screens (ui/page.ts) silently fall back to it, which is exactly
   what happened when the home screen stopped being a menu card. */
.menu .menu-btn.primary, .pg .menu-btn.primary {
  background: linear-gradient(180deg, #e8cc74 0%, #c9a84a 55%, #a07830 100%);
  border-color: #f0deae; color: #241a08; font-weight: 800; letter-spacing: 0.5px;
  text-shadow: 0 1px 0 rgba(255, 255, 255, 0.25);
}
.menu .menu-btn.primary:hover:not(:disabled), .pg .menu-btn.primary:hover:not(:disabled) {
  box-shadow: 0 0 18px rgba(216, 180, 90, 0.45); border-color: #fff2c8;
}
.menu-label { font-size: 11px; color: #7e93b2; margin: 10px 0 4px; }
.menu-input {
  width: 100%; padding: 8px 10px; border-radius: 6px; border: 1px solid #2e4468;
  background: #0b1220; color: #c9d9ee; font-size: 14px; outline: none;
}
.menu-input:focus { border-color: #5b84c9; }
.menu-btn {
  display: block; width: 100%; margin-top: 8px; padding: 10px; border-radius: 6px;
  border: 1px solid #2e4468; background: #142038; color: #c9d9ee;
  font-size: 14px; font-weight: 600; cursor: pointer;
  transition: border-color 0.15s ease, background 0.15s ease, transform 0.15s ease;
}
.menu-btn:hover { border-color: #5b84c9; }
.menu-btn:hover:not(:disabled) { transform: translateY(-1px); }
.menu-btn.primary { background: #1d3a63; border-color: #3d6ba0; }
.menu-btn:disabled { opacity: 0.4; cursor: default; }
/* The row carries the vertical rhythm itself and strips the button's own
   top margin: inside a stretched flex row that margin made the input box
   taller than its button and shoved it up into the control above (the
   overlapping boxes on the play-with-friends card). */
.menu-row { display: flex; gap: 8px; margin-top: 8px; }
.menu-row > * { flex: 1; }
.menu-row > .menu-btn { margin-top: 0; }
.menu-status { font-size: 13px; color: #aac2dd; margin-top: 12px; min-height: 18px; }
.menu-code { font-size: 30px; font-weight: 800; letter-spacing: 6px; text-align: center; margin: 8px 0; }
.menu-players { font-size: 13px; margin: 6px 0 10px; color: #aac2dd; }
.menu-card.select { width: min(1780px, 97vw); max-height: 96vh; }
.menu-select-layout { display: flex; gap: 22px; align-items: flex-start; }
/* Champions and your bots on two tabs: a bot card wears its champion's
   face, and beside the roster that read as the same champion twice. */
.menu-tabs { display: flex; gap: 6px; margin: 2px 0 6px; }
.menu-tab {
  padding: 6px 14px; border-radius: 6px; border: 1px solid #2c4160; background: #101a2c;
  color: #7e93b2; cursor: pointer; font-size: 12px; font-weight: 700;
}
.menu-tab:hover { border-color: #5b84c9; }
.menu-tab.on { color: #e6eefc; border-color: #5b84c9; background: #1d3a63; }
.menu-champ.bot { position: relative; }
.menu-champ-badge {
  position: absolute; top: 6px; left: 6px; z-index: 1; padding: 2px 6px; border-radius: 4px;
  background: #1d3a63; border: 1px solid #5b84c9; color: #cfe3ff;
  font-size: 9px; font-weight: 800; letter-spacing: 1px;
}
.menu-select-main { flex: 1; min-width: 0; }
.menu-select-side { width: 300px; flex: none; }
.menu-grid { display: grid; grid-template-columns: repeat(5, 1fr); gap: 12px; margin: 6px 0 4px; }
.menu-champ {
  padding: 0; border-radius: 10px; border: 1px solid #28405e; background: #0f1930;
  color: #c9d9ee; font-size: 12px; text-align: left; cursor: pointer;
  position: relative; aspect-ratio: 3 / 4; overflow: hidden; display: block;
  transition: transform 0.12s ease, box-shadow 0.12s ease, border-color 0.12s ease;
}
.menu-champ:hover {
  border-color: #5b84c9; transform: translateY(-3px);
  box-shadow: 0 10px 24px rgba(0, 0, 0, 0.5);
}
.menu-champ.picked {
  border-color: #6aa8e8;
  box-shadow: 0 0 0 2px rgba(106, 168, 232, 0.45), 0 10px 24px rgba(0, 0, 0, 0.5);
}
.menu-champ-portrait {
  position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover;
  background: radial-gradient(circle at 50% 38%, #1d3a63 0%, #0a1120 90%);
}
/* Forged champions have no art pipeline yet: a monogram stands where the
   portrait chain would. */
.menu-champ-monogram {
  position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
  padding-bottom: 26px; font-size: 46px; font-weight: 800; letter-spacing: 1px;
  background: radial-gradient(circle at 50% 38%, #3a2d63 0%, #0a1120 90%);
  color: #b9a8e8; text-shadow: 0 2px 10px rgba(0, 0, 0, 0.6);
}
.menu-champ-body {
  position: absolute; left: 0; right: 0; bottom: 0; padding: 30px 10px 9px; min-width: 0;
  background: linear-gradient(180deg, rgba(3, 6, 14, 0) 0%, rgba(3, 6, 14, 0.92) 62%);
}
.menu-champ-name { font-weight: 800; font-size: 15px; letter-spacing: 0.3px; }
.menu-champ-role { font-size: 10px; font-weight: 700; margin-top: 2px; }
.menu-champ-blurb {
  font-size: 10px; color: #7e93b2; margin-top: 2px; line-height: 1.35;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
}
/* The wall (ADR 0018): a locked champion stays readable, because it is
   what the shop is selling. Dimmed and desaturated, never hidden. */
.menu-champ.locked .menu-champ-portrait { filter: grayscale(0.85) brightness(0.55); }
.menu-champ.locked { border-color: #23324a; cursor: not-allowed; }
.menu-champ.locked:hover { transform: none; box-shadow: none; border-color: #23324a; }
.menu-champ-standing {
  font-size: 10px; font-weight: 800; letter-spacing: 0.4px; margin-top: 3px; color: #e8cc74;
}
.menu-champ-standing.free { color: #8fd0a8; }
.menu-wall-note {
  font-size: 12px; color: #e8cc74; line-height: 1.4; margin: 4px 0 2px; min-height: 0;
}
.menu-wall-note:empty { display: none; }
@media (max-width: 1100px) {
  /* Column direction turns align-items horizontal: without stretch the main
     column collapses to the grid's min-content and the champion cards
     become unreadable slivers on a phone. */
  .menu-select-layout { flex-direction: column; align-items: stretch; }
  .menu-select-side { width: 100%; }
  .menu-grid { grid-template-columns: repeat(3, 1fr); }
}
@media (max-width: 600px) {
  /* A phone held upright: three columns leave a card 90px wide, and the
     desktop caption (name, role, blurb, price) covers the whole portrait;
     the player saw big names and no champions. Two columns, a smaller
     caption, and no blurb: the portrait is what the card is. */
  .menu-grid { grid-template-columns: repeat(2, 1fr); gap: 8px; }
  .menu-champ-body { padding: 22px 7px 6px; }
  .menu-champ-name { font-size: 12px; letter-spacing: 0.2px; }
  .menu-champ-role { font-size: 9px; }
  .menu-champ-blurb { display: none; }
  .menu-champ-standing { font-size: 9px; margin-top: 2px; }
}
.menu-sigils { display: flex; gap: 6px; margin: 6px 0; }
.menu-sigil {
  flex: 1; padding: 7px 4px; border-radius: 6px; border: 1px solid #55482a; background: #16141f;
  color: #d8c9a0; font-size: 11px; text-align: center; cursor: pointer;
}
.menu-sigil.picked { border-color: #d8b45a; background: #3d3312; }
.menu-skins { display: flex; gap: 6px; margin: 6px 0; flex-wrap: wrap; }
.menu-skin {
  padding: 6px 10px 6px 26px; border-radius: 6px; border: 1px solid #28405e;
  background: #0f1930; color: #c9d9ee; font-size: 11px; cursor: pointer;
  position: relative;
}
.menu-skin.picked { border-color: #6aa8e8; background: #1d3a63; }
.menu-skin-swatch {
  position: absolute; left: 7px; top: 50%; transform: translateY(-50%);
  width: 13px; height: 13px; border-radius: 3px; border: 1px solid #0008;
}
.menu-teams { display: flex; gap: 14px; font-size: 12px; margin-bottom: 6px; }
.menu-team { flex: 1; }
.menu-team h4 { margin: 0 0 3px; font-size: 12px; }
.menu-team.blue h4 { color: #9dbcf5; }
.menu-team.red h4 { color: #f5a3a3; }
/* The lane row (ADR 0026): four choices, the one on screen lit, a lane the
   team has no room left in greyed. Never .menu-champ: every e2e script
   picks a champion by that class. The practice select's enemy bots row
   (.menu-choices) wears the same buttons under its own class, so nothing
   that looks for a lane finds it. */
.menu-lanes, .menu-choices { display: flex; gap: 6px; margin: 6px 0; }
.menu-lane, .menu-choice {
  flex: 1; padding: 7px 2px; border-radius: 6px; border: 1px solid #28405e; background: #0f1930;
  color: #c9d9ee; font-size: 11px; text-align: center; cursor: pointer; white-space: nowrap;
}
.menu-lane.picked, .menu-choice.picked {
  border-color: #6aa8e8; background: #1d3a63; color: #e6eefc;
}
.menu-lane:disabled, .menu-choice:disabled { cursor: default; }
.menu-lane.full { opacity: 0.35; }
.menu-lanes.held .menu-lane:not(.picked),
.menu-choices.held .menu-choice:not(.picked) { opacity: 0.45; }
.menu-lane-note { font-size: 11px; color: #e8cc74; line-height: 1.35; margin: 2px 0 4px; }
.menu-lane-note:empty { display: none; }
/* The own team's lane board: who claimed which lane, you on yours. */
.menu-team.board { flex: 1.6; }
.menu-board-row { display: flex; gap: 6px; line-height: 1.5; color: #aac2dd; }
.menu-board-row b {
  flex: none; width: 72px; color: #7e93b2; font-weight: 700; white-space: nowrap;
}
/* Not .own: the profile panel's .own (own_panel_view.ts) is global and
   stacked the row's lane and name with a gap under them. */
.menu-board-row.mine { color: #e6eefc; }
.menu-board-row.mine b { color: #9dbcf5; }
.menu-board-note { color: #7e93b2; font-size: 11px; line-height: 1.35; margin-top: 2px; }
@media (orientation: landscape) and (max-height: 500px) {
  /* A phone held sideways (844x390): stacked, the rail sat about 1400px
     down a 374px scroller, and nobody reached the lanes or Lock in. The
     cards scroll small on the left; the rail stands beside them with the
     lane row on top and Lock in pinned to its foot. */
  .menu-card.select {
    height: 96vh; max-height: 96vh; padding: 8px 12px; overflow: hidden;
    display: flex; flex-direction: column;
  }
  .menu-card.select .menu-title { font-size: 16px; margin: 0 0 2px; }
  .menu-select-layout {
    flex-direction: row; align-items: stretch; gap: 12px; flex: 1; min-height: 0;
  }
  .menu-select-main { overflow-y: auto; min-height: 0; }
  .menu-select-side {
    width: 252px; overflow-y: auto; min-height: 0; display: flex; flex-direction: column;
  }
  .menu-grid { grid-template-columns: repeat(5, 1fr); gap: 6px; }
  .menu-champ-body { padding: 16px 5px 4px; }
  .menu-champ-name { font-size: 11px; letter-spacing: 0.1px; }
  .menu-champ-role { font-size: 9px; }
  .menu-champ-blurb { display: none; }
  .menu-champ-standing { font-size: 8px; margin-top: 1px; }
  .menu-label { margin: 4px 0 2px; }
  .menu-lane-block { order: -1; }
  .menu-lanes, .menu-choices { margin: 2px 0 4px; }
  .menu-teams { gap: 10px; font-size: 11px; margin: 2px 0; }
  .menu-team h4 { font-size: 11px; margin: 0 0 1px; }
  .menu-board-row { line-height: 1.3; }
  .menu-board-row b { width: 64px; }
  .menu-board-note { font-size: 10px; margin-top: 1px; }
  .menu-sigils, .menu-skins { margin: 2px 0 4px; }
  .menu-sigil { padding: 5px 2px; font-size: 10px; }
  .menu-skin { padding: 4px 8px 4px 24px; }
  .menu-select-actions {
    position: sticky; bottom: 0; margin-top: auto; padding-top: 2px;
    background: rgb(9, 14, 26); display: flex; flex-wrap: wrap; gap: 0 6px;
  }
  .menu-select-actions .menu-btn { flex: 1 1 0; margin-top: 4px; padding: 8px 6px; }
  .menu-select-actions .menu-status {
    flex-basis: 100%; order: 1; margin-top: 2px; font-size: 11px; min-height: 0;
  }
  .menu .menu-select-actions { background: rgb(6, 10, 20); }
}
@media (max-width: 1100px), (orientation: landscape) and (max-height: 500px) {
  /* The rail scrolls under a pinned Lock in on a small screen: the choices
     come first (lane, sigils, skin) and the team boards after them, which
     had pushed the sigils below the first screen. */
  .menu-select-side { display: flex; flex-direction: column; }
  .menu-select-side .menu-lane-block { order: -1; }
  .menu-select-side .menu-teams { order: 1; }
  .menu-select-side .menu-select-actions { order: 2; }
}
/* The private lobby (ADR 0036): one line a member, its tags after the
   name, the host's Remove and a Guest's Change as small links. */
.menu-lobby-rows { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.menu-lobby-row { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 6px;
  min-width: 0; line-height: 1.35; }
.menu-lobby-who { min-width: 0; overflow-wrap: anywhere; }
.menu-lobby-tag { font-size: 10.5px; color: #c9a84a; }
.menu-lobby-link { margin: 0; padding: 0; border: 0; background: none; font: inherit;
  font-size: 11px; color: #9db2cf; text-decoration: underline; cursor: pointer; }
.menu-lobby-link:hover, .menu-lobby-link:focus-visible { color: #fff3cf; outline: none; }
.menu-lobby-empty { color: #7e93b2; }
.menu-lobby-status { margin-top: 6px; }
.menu-lobby-status[hidden], .menu-lobby-notice[hidden], .menu-lobby-hint[hidden],
  .menu-lobby-name[hidden] { display: none; }
.menu-lobby-notice { margin: 6px 0 0; font-size: 13px; color: #f5c48a; }
.menu-lobby-hint { margin: 6px 0 0; font-size: 12px; color: #c9a84a; }
.menu-lobby-name { margin: 4px 0 6px; }
.menu-lobby-name .menu-input { font-size: 16px; min-width: 0; flex: 2 1 0; }
.menu-lobby-name-say { margin-top: 4px; font-size: 11px; color: #9db2cf; }
.menu-teams .menu-team { min-width: 0; }
@media (orientation: landscape) and (max-height: 500px) {
  /* A phone held sideways: the code smaller and the calls side by side,
     so the card scrolls as little as it can. */
  .menu-card.lobby { padding: 10px 14px; max-height: 96vh; }
  .menu-card.lobby .menu-title { font-size: 16px; }
  .menu-card.lobby .menu-code { font-size: 22px; margin: 2px 0; }
  .menu-card.lobby .menu-btn { padding: 7px; }
  .menu-lobby-actions { display: flex; flex-wrap: wrap; gap: 0 6px; }
  .menu-lobby-actions .menu-btn { flex: 1 1 0; min-width: 0; }
}
/* The landing's dress on the pre-game cards (the queue, the lobby, champion
   select, the notices, the loading card): dark cards edged in gold over the
   painted backdrop, titles in Cinzel gold, and gold, not blue, on what is
   chosen. They read as another game's screens between the landing and the
   match (the maintainer, 2026-10-02). The teams keep their blue and red. */
.menu .menu-card {
  background: rgba(6, 10, 20, 0.86); border: 1px solid #6b5a2e; border-radius: 14px;
  box-shadow: 0 22px 60px rgba(0, 0, 0, 0.55), 0 0 34px rgba(232, 196, 108, 0.1);
}
.menu .menu-title {
  font-family: Cinzel, Georgia, 'Times New Roman', serif; font-weight: 700;
  letter-spacing: 2px; text-transform: uppercase; color: #f0dca0;
  text-shadow: 0 2px 12px rgba(0, 0, 0, 0.7);
}
.menu .menu-sub, .menu .menu-status, .menu .menu-players { color: #a9b9cf; }
.menu .menu-label { color: #c9a84a; letter-spacing: 0.4px; }
.menu .menu-btn:not(.primary) {
  background: rgba(14, 18, 28, 0.9); border-color: #6b5a2e; color: #e6dcb8;
}
.menu .menu-btn:not(.primary):hover:not(:disabled) { border-color: #c9a84a; color: #fff3cf; }
.menu .menu-input { border-color: #4a3f22; background: rgba(10, 13, 22, 0.9); }
.menu .menu-input:focus { border-color: #c9a84a; }
.menu .menu-tab { background: rgba(14, 18, 28, 0.9); border-color: #4a3f22; color: #b9ab80; }
.menu .menu-tab:hover { border-color: #c9a84a; }
.menu .menu-tab.on { background: #3d3312; border-color: #d8b45a; color: #f6e4aa; }
.menu .menu-champ { border-color: rgba(201, 168, 74, 0.3); background: #0d1220; }
.menu .menu-champ:hover { border-color: #c9a84a; }
.menu .menu-champ.picked {
  border-color: #e8c46c;
  box-shadow: 0 0 0 2px rgba(232, 196, 108, 0.55), 0 0 26px rgba(232, 196, 108, 0.32),
    0 10px 24px rgba(0, 0, 0, 0.5);
}
.menu .menu-champ.locked, .menu .menu-champ.locked:hover { border-color: #2a2618; }
.menu .menu-champ-name { color: #f6ecd0; }
.menu .menu-lane, .menu .menu-choice, .menu .menu-skin {
  background: rgba(14, 18, 28, 0.9); border-color: #4a3f22; color: #e6dcb8;
}
.menu .menu-lane.picked, .menu .menu-choice.picked, .menu .menu-skin.picked {
  background: #3d3312; border-color: #d8b45a; color: #fff3cf;
}
/* How far the loading card has come (src/main.ts loadOrchard). */
.menu-progress {
  height: 6px; margin-top: 6px; border-radius: 3px; overflow: hidden;
  background: rgba(201, 168, 74, 0.16);
}
.menu-progress i {
  display: block; height: 100%; width: 0; border-radius: 3px;
  background: linear-gradient(90deg, #a07830, #e8cc74); transition: width 0.3s ease;
}
`;

let cssInstalled = false;
// Exported because the landing page and the sign-in form use .menu-btn and
// .menu-input without ever opening a menu card: without this they render
// as bare browser controls, which is exactly the bug it was written for.
export function ensureMenuCss(): void {
  if (cssInstalled) return;
  cssInstalled = true;
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
}

// backdrop: every pre-game screen gets the animated canvas behind its card.
// Exported so the sign-in screen (ui/auth.ts) is the same card as the rest
// of the pre-game flow rather than a second look bolted in front of it.
export function screen(
  container: HTMLElement,
  backdrop = true,
): { root: HTMLElement; card: HTMLElement } {
  ensureMenuCss();
  const root = document.createElement('div');
  root.className = 'menu';
  // The interface size the player set, or the screen's (src/game/ui_scale.ts).
  applyUiScale(root, effectiveUiScale(getSettings().uiScale, window.innerHeight));
  // The landing's painted backdrop (ui/home_backdrop.ts), so the screens
  // between the landing and the match read as the same game.
  if (backdrop) startBackdrop(root);
  const card = document.createElement('div');
  card.className = 'menu-card';
  root.appendChild(card);
  container.appendChild(root);
  return { root, card };
}

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

export interface QueueController {
  setStatus(count: number, needed: number, startsIn: number | null, ready: boolean): void;
  remove(): void;
}

// `cancelLabel`: a party's queue reads Back to the lobby (ADR 0036).
export function showQueue(
  container: HTMLElement,
  onStartNow: () => void,
  onCancel: () => void,
  cancelLabel = 'Cancel',
): QueueController {
  const { root, card } = screen(container);
  card.append(el('h1', 'menu-title', 'In queue'));
  const status = el('div', 'menu-status', 'Joining the queue...');
  const startNow = el('button', 'menu-btn primary', 'Start now with bots') as HTMLButtonElement;
  startNow.addEventListener('click', () => {
    // Inside the click gesture, so the match opens already fullscreen.
    requestGameFullscreen();
    onStartNow();
  });
  const cancel = el('button', 'menu-btn', cancelLabel);
  cancel.addEventListener('click', () => {
    root.remove();
    onCancel();
  });
  card.append(status, startNow, cancel);
  return {
    setStatus(count, _needed, startsIn, ready) {
      const text = queueText(count, startsIn, ready);
      status.textContent = text.status;
      startNow.textContent = text.button;
      startNow.disabled = ready;
    },
    remove() {
      root.remove();
    },
  };
}

export interface LobbyController {
  // Every lobby message, as the server sent it (ADR 0036).
  update(msg: LobbyMsg): void;
  remove(): void;
}

export interface LobbyHandlers {
  onStart: () => void;
  onLeave: () => void;
  onPickTeam: (team: TeamId) => void;
  onQueueParty: () => void;
  // The host's Remove, by the member's number in the lobby.
  onRemove: (member: number) => void;
  // A held seat taken back (hello).
  onRejoin: () => void;
  // A Guest's session: its own row offers Change, and the hint for a
  // handed-out name shows to a Guest host.
  guest: boolean;
  // The rename route, injectable for a test (ui/ladder_box.ts saveName).
  saveName?: (name: string) => Promise<SaveOutcome>;
}

export function showLobby(container: HTMLElement, h: LobbyHandlers): LobbyController {
  const { root, card } = screen(container);
  card.classList.add('lobby');
  card.append(el('h1', 'menu-title', 'Private lobby'));
  const codeEl = el('div', 'menu-code', '------');
  const friends = h.guest ? null : friendPanel();
  if (friends) friends.panel.hidden = true;

  // The invite link: one click to share, one click for the friend to land
  // here (src/main.ts consumes ?join=CODE at boot).
  let link = '';
  const copy = el('button', 'menu-btn', 'Copy invite link');
  copy.addEventListener('click', () => {
    if (!link) return;
    void navigator.clipboard?.writeText(link).then(() => {
      copy.textContent = 'Link copied!';
      window.setTimeout(() => {
        copy.textContent = 'Copy invite link';
      }, 1600);
    });
  });

  // What the lobby is doing, a refusal that left it standing, and the
  // hint for a Guest host still wearing a handed-out name.
  const status = el('div', 'menu-status menu-lobby-status');
  status.hidden = true;
  const notice = el('div', 'menu-lobby-notice');
  notice.setAttribute('role', 'status');
  notice.hidden = true;
  const hint = el('div', 'menu-lobby-hint');
  hint.hidden = true;
  let noticeTimer = 0;
  const showNoticeLine = (text: string): void => {
    window.clearTimeout(noticeTimer);
    notice.textContent = text;
    notice.hidden = false;
    noticeTimer = window.setTimeout(() => {
      notice.hidden = true;
    }, LOBBY_NOTICE_MS);
  };

  // Two team columns with a switch button each: friends duo on one side
  // against the bot fill, or split into two human sides.
  const teamsWrap = el('div', 'menu-teams');
  const cols = ([0, 1] as const).map((team) => {
    const box = el('div', 'menu-team');
    box.appendChild(el('h4', '', `Team ${team + 1}`));
    const list = el('div', 'menu-lobby-rows');
    const btn = el('button', 'menu-btn', 'Play on this side');
    btn.addEventListener('click', () => h.onPickTeam(team));
    box.append(list, btn);
    teamsWrap.appendChild(box);
    return { box, list, btn };
  });

  // A Guest's own name, changed in place (the own panel's rules): the
  // server renames the member live and the next lobby message shows it.
  const nameForm = el('form', 'menu-lobby-name');
  nameForm.hidden = true;
  const field = el('input', 'menu-input') as HTMLInputElement;
  field.type = 'text';
  field.maxLength = NAME_FIELD_MAX;
  field.autocomplete = 'off';
  field.setAttribute('autocapitalize', 'off');
  field.spellcheck = false;
  field.enterKeyHint = 'done';
  field.setAttribute('aria-label', OWN_FIELD_LABEL);
  const save = el('button', 'menu-btn primary', OWN_SAVE) as HTMLButtonElement;
  save.type = 'submit';
  const cancel = el('button', 'menu-btn', OWN_CANCEL) as HTMLButtonElement;
  cancel.type = 'button';
  const nameRow = el('div', 'menu-row');
  nameRow.append(field, save, cancel);
  const nameSay = el('div', 'menu-lobby-name-say');
  nameForm.append(el('div', 'menu-label', OWN_FIELD_LABEL), nameRow, nameSay);
  let myName = '';
  let busy = false;
  const openName = (): void => {
    field.value = lobbyNameValue(myName);
    nameSay.textContent = OWN_FIELD_HINT;
    nameForm.hidden = false;
    field.focus();
    field.select();
  };
  cancel.addEventListener('click', () => {
    nameForm.hidden = true;
  });
  nameForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if (busy) return;
    const typed = field.value.trim();
    if (typed === myName) {
      nameForm.hidden = true;
      return;
    }
    const wrong = nameShapeError(typed);
    if (wrong) {
      nameSay.textContent = wrong;
      field.focus();
      return;
    }
    busy = true;
    save.disabled = true;
    void (h.saveName ?? saveName)(typed).then((out) => {
      busy = false;
      save.disabled = false;
      if (!out.ok) {
        nameSay.textContent = out.error;
        field.focus();
        return;
      }
      nameForm.hidden = true;
    });
  });

  const rejoin = el('button', 'menu-btn primary', LOBBY_REJOIN);
  rejoin.style.display = 'none';
  rejoin.addEventListener('click', () => {
    // Inside the click gesture, so the match opens already fullscreen.
    requestGameFullscreen();
    h.onRejoin();
  });
  const start = el('button', 'menu-btn primary', 'Start match');
  start.style.display = 'none';
  start.addEventListener('click', () => {
    // Inside the click gesture, so the match opens already fullscreen.
    requestGameFullscreen();
    h.onStart();
  });
  // Host only, parties of up to five: the whole lobby queues publicly
  // on ONE side (the two-column split above is for private matches).
  const party = el('button', 'menu-btn', 'Queue as a party') as HTMLButtonElement;
  party.style.display = 'none';
  party.addEventListener('click', h.onQueueParty);
  const leave = el('button', 'menu-btn', 'Leave');
  leave.addEventListener('click', () => {
    friends?.stop();
    window.clearTimeout(noticeTimer);
    root.remove();
    h.onLeave();
  });
  const actions = el('div', 'menu-lobby-actions');
  actions.append(rejoin, start, party, leave);
  card.append(
    el('div', 'menu-label', 'Share this code'),
    codeEl,
    copy,
    ...(friends ? [friends.panel] : []),
    status,
    notice,
    hint,
    teamsWrap,
    nameForm,
    actions,
  );

  const rowEl = (row: LobbyRow): HTMLElement => {
    const line = el('div', 'menu-lobby-row');
    line.appendChild(el('span', 'menu-lobby-who', row.name));
    for (const tag of row.tags) line.appendChild(el('span', 'menu-lobby-tag', tag));
    if (row.change) {
      const change = el('button', 'menu-lobby-link', LOBBY_CHANGE);
      change.type = 'button';
      change.setAttribute('aria-label', OWN_CHANGE_LABEL);
      change.addEventListener('click', openName);
      line.appendChild(change);
    }
    if (row.remove) {
      const remove = el('button', 'menu-lobby-link', LOBBY_REMOVE);
      remove.type = 'button';
      remove.setAttribute('aria-label', `${LOBBY_REMOVE} ${row.name}`);
      remove.addEventListener('click', () => h.onRemove(row.n));
      line.appendChild(remove);
    }
    return line;
  };

  return {
    update(msg) {
      codeEl.textContent = msg.code;
      link = inviteUrl(window.location.origin, msg.code);
      myName = msg.players.find((p) => p.you)?.name ?? myName;
      const rows = lobbyRows(msg, h.guest);
      for (const team of [0, 1] as const) {
        const col = cols[team]!;
        col.box.className = `menu-team ${teamClass(team, msg.team)}`;
        const members = rows.filter((r) => r.team === team);
        col.list.replaceChildren(
          ...(members.length > 0
            ? members.map(rowEl)
            : [el('div', 'menu-lobby-empty', 'Empty (bots fill in)')]),
        );
        // Your own side needs no button; a full side takes nobody else.
        col.btn.style.display = msg.team === team ? 'none' : 'block';
        col.btn.disabled = seatedOn(msg.players, team) >= 5;
      }
      const said = lobbyStatus(msg);
      status.textContent = said.line;
      status.hidden = said.line === '';
      rejoin.style.display = said.rejoin ? 'block' : 'none';
      // A message without a notice leaves the last one up.
      if (msg.notice) showNoticeLine(msg.notice);
      const hinted = lobbyHint(msg, h.guest);
      hint.textContent = hinted ?? '';
      hint.hidden = hinted === null;
      const starts = canStart(msg);
      friends?.setLobby(msg.code, starts);
      start.style.display = starts ? 'block' : 'none';
      party.style.display = starts ? 'block' : 'none';
      party.disabled = !partyFits(msg.players);
    },
    remove() {
      friends?.stop();
      window.clearTimeout(noticeTimer);
      root.remove();
    },
  };
}

export interface SelectController {
  setLocked(locked: number, total: number, taken?: readonly string[]): void;
  // The own team's lane claims (select_update, ADR 0026): the board, the
  // greyed lanes, and the player's own lane when a teammate claimed it
  // first.
  setClaims(claims: readonly SelectClaim[]): void;
  remove(): void;
}

// One community card at Forge-queue select: another creator's shared
// champion (the gallery's playable listing), liked ones pinned first.
export interface CommunityPick {
  def: ForgedChampionDef;
  creator: string;
  likes: number;
  likedByMe: boolean;
  // Splash path relative to the server's asset route, when one exists.
  splash?: string | null;
  // Model pointers the select screen forwards to the render registry, so a
  // community champion plays as its generated model.
  model?: string | null;
  family?: string | null;
  weapon?: string | null;
  clips?: Record<string, string> | null;
  clipFiles?: Record<string, string> | null;
  display?: import('../sim/forge/display').ForgedDisplay | null;
  // The chosen spell icon per slot, so the HUD wears the creator's art.
  icons?: Record<string, string> | null;
}

// One of the account's own finalized champions at Forge-queue select.
export interface ForgedPick {
  def: ForgedChampionDef;
  splash?: string | null;
}

// The account's own bots, offered at select (ADR 0013): picking one seats
// the bot and makes the person its coach.
export interface BotPick {
  id: string;
  name: string;
  championId: string;
  sigils: [string, string];
  skin: number;
  version: number;
  playbook?: PlaybookDef;
}

// What Lock in hands the flow: the champion (or the bot's), the sigils,
// the skin, the bot seated, and the lane the seat asks for (ADR 0026).
export interface SelectLock {
  championId: string;
  sigils: [string, string];
  skin: number;
  botId?: string;
  lane: LanePreference;
  // The practice select's enemy bots row, when it has one.
  practiceBots?: PracticeBots;
}

export interface SelectOptions {
  // Everyone in the select, online; null for the practice select.
  roster: SelectPlayer[] | null;
  // The player's own index in roster (select_start.self); null offline.
  self: number | null;
  team: TeamId;
  deadline: number | null;
  onLock: (lock: SelectLock) => void;
  // A lane clicked before Lock in: online, the claim goes to the server,
  // which shows it to the team.
  onLane?: (lane: LanePreference) => void;
  // Forge queue: the account's finalized forged champions, offered in
  // their own section under the roster grid.
  forged?: readonly ForgedPick[];
  // Forge queue: the community tab, every shared champion popular first.
  community?: readonly CommunityPick[];
  // The account's own bots (classic queue): the bot plays, the person coaches.
  bots?: readonly BotPick[];
  // What the account holds and what the week lends it (ADR 0018). Null is
  // the absence of a wall, which is what the practice match is.
  collection?: CollectionState | null;
  // The way out without a pick, where there is one: the practice select
  // answers to nobody, so it can be left; an online select is a team's
  // clock and cannot.
  onBack?: () => void;
  // The practice select only: who the opponents' lane seats play
  // (src/game/practice_bots.ts), lit as the viewer last chose; Lock in
  // hands the choice back. Absent, as online, the row is not there.
  practiceBots?: PracticeBots;
}

export function showSelect(container: HTMLElement, opts: SelectOptions): SelectController {
  const { roster, self, team, deadline, onLock, forged, community, bots, collection, onBack } =
    opts;
  // The champion models start downloading while the player picks, once
  // the Star Orchard's model is in (game/model_grace.ts): the match cannot
  // open without the map, and on a slow line the models beside it made it
  // come in last. Usually the map is in long before, and they start at once.
  void modelsAfterMap(prefetchStarOrchard, () => preloadChampionAssets());
  const { root, card } = screen(container);
  card.classList.add('select');
  card.append(el('h1', 'menu-title', 'Champion select'));

  // Online, the own team's box is its lane board (filled by renderLanes);
  // the other team's shows names only: lanes stay inside a team, as the
  // taken champions do.
  let teamsBox: HTMLElement | null = null;
  let board: HTMLElement | null = null;
  if (roster) {
    const teams = el('div', 'menu-teams');
    for (const t of [0, 1] as const) {
      const box = el('div', `menu-team ${teamClass(t, team)}`);
      box.appendChild(el('h4', '', t === team ? `Team ${t + 1} (you)` : `Team ${t + 1}`));
      if (t === team) {
        box.classList.add('board');
        board = el('div', 'menu-board');
        box.appendChild(board);
      } else {
        box.appendChild(
          el(
            'div',
            '',
            roster
              .filter((p) => p.team === t)
              .map((p) => p.name)
              .join(', ') || '-',
          ),
        );
      }
      teams.appendChild(box);
    }
    teamsBox = teams;
  }

  let championId: string | null = null;
  let botId: string | null = null;
  let skinIndex = 0;
  let takenSet = new Set<string>();
  const sigils: string[] = ['riftstep', 'mend'];

  // The lane row (ADR 0026, src/ui/lane_select.ts): the lane on screen
  // follows the champion until the player clicks one; a bot card shows the
  // bot's own lane and holds the row; Lock in holds it for good.
  let claims: readonly SelectClaim[] = [];
  let role: ChampionRole | null = null;
  let champName: string | null = null;
  let heldLane: LanePreference | null = null;
  // The bot card picked, when one is: its playbook's lanes decide.
  let heldBot: { lanes?: readonly LanePreference[] } | null = null;
  let lockedIn = false;
  // The practice select's enemy bots (rendered under the lane row below).
  let practiceBots: PracticeBots | null = opts.practiceBots ?? null;
  const beside = (): LanePreference[] => claimsBeside(claims, self);
  let choice: LaneChoice = preselect(null, beside());
  const laneRow = el('div', 'menu-lanes');
  const laneNote = el('div', 'menu-lane-note', '');
  const laneButtons = new Map<LanePreference, HTMLButtonElement>();
  const renderLanes = (): void => {
    const taken = beside();
    const shown = heldLane ?? choice.lane;
    // The Range (src/game/practice_bots.ts) holds the row with nothing lit.
    const rangeNote = practiceLaneNote(practiceBots);
    const held = heldLane !== null || lockedIn || rangeNote !== null;
    laneRow.classList.toggle('held', held);
    for (const [lane, b] of laneButtons) {
      const full = heldLane === null && lane !== shown && laneFull(taken, lane);
      b.classList.toggle('picked', rangeNote === null && lane === shown);
      b.classList.toggle('full', full);
      b.disabled = held || full;
    }
    laneNote.textContent =
      rangeNote ??
      (heldLane !== null
        ? `Your bot holds ${laneWords(heldLane)}: its lane is set in the Academy.`
        : (forestWarning(choice.lane, champName, role) ?? ''));
    if (board && roster) {
      board.textContent = '';
      for (const row of laneBoard(claims, roster, self, shown)) {
        const line = el('div', `menu-board-row${row.own ? ' mine' : ''}`);
        line.append(el('b', '', row.label), el('span', '', row.who.join(', ') || '-'));
        board.appendChild(line);
      }
      const waiting = stillChoosing(claims, roster, self, team);
      board.appendChild(
        el(
          'div',
          'menu-board-note',
          waiting.length > 0
            ? `Still choosing: ${waiting.join(', ')}. Bots fill the rest.`
            : 'Bots fill the rest.',
        ),
      );
    }
  };
  for (const lane of LANE_CHOICES) {
    const btn = el('button', 'menu-lane', laneTitle(lane)) as HTMLButtonElement;
    btn.addEventListener('click', () => {
      if (heldLane !== null || lockedIn || practiceLaneNote(practiceBots) !== null) return;
      const already = choice.chosen && choice.lane === lane;
      const next = chooseLane(choice, lane, beside());
      if (next === choice) return;
      choice = next;
      renderLanes();
      if (!already) opts.onLane?.(lane);
    });
    laneButtons.set(lane, btn);
    laneRow.appendChild(btn);
  }
  // The practice select's enemy bots (src/game/practice_bots.ts): three
  // buttons under the lane row, in its style, held once locked in.
  const botsChoiceRow = el('div', 'menu-choices');
  const botsChoiceButtons = new Map<PracticeBots, HTMLButtonElement>();
  const renderBotsChoice = (): void => {
    botsChoiceRow.classList.toggle('held', lockedIn);
    for (const [option, b] of botsChoiceButtons) {
      b.classList.toggle('picked', option === practiceBots);
      b.disabled = lockedIn;
    }
  };
  if (practiceBots !== null) {
    for (const option of PRACTICE_BOTS) {
      const btn = el('button', 'menu-choice', practiceBotsTitle(option)) as HTMLButtonElement;
      attachTooltip(btn, () => [practiceBotsHint(option)]);
      btn.addEventListener('click', () => {
        if (lockedIn) return;
        practiceBots = option;
        renderBotsChoice();
        renderLanes();
      });
      botsChoiceButtons.set(option, btn);
      botsChoiceRow.appendChild(btn);
    }
    renderBotsChoice();
  }
  // A card picked: the lane follows a champion's home lane (unless chosen),
  // or shows the bot's and holds the row.
  const laneFor = (
    nextRole: ChampionRole | null,
    name: string | null,
    bot: { lanes?: readonly LanePreference[] } | null = null,
  ): void => {
    role = nextRole;
    champName = name;
    heldBot = bot;
    heldLane = bot ? botLane(bot.lanes, role, beside()) : null;
    choice = onChampion(choice, role, beside());
    renderLanes();
  };
  renderLanes();

  // Skin picker: cosmetic variants of the picked champion (CONTEXT.md).
  const teamCss = '#4a7dd6';
  const preview = pickPreview(TEAM_TINT[0]);
  const skinLabel = el('div', 'menu-label', 'Skin (cosmetic only)');
  const skinRow = el('div', 'menu-skins');
  // What the earned skin's chip counts from (src/ui/earned_pick.ts). Until
  // it is read, and for a visitor, that skin is locked.
  let progress: Progress | null = null;
  // The last skin picked that can be worn: what Lock in asks for while a
  // locked one is on the turning body.
  let wornSkin = 0;
  const paintSkins = (): void => {
    // No champion of one's own picked, no skins to choose from: no heading.
    skinLabel.hidden = !championId;
    if (!championId) {
      skinRow.textContent = '';
      return;
    }
    paintSkinRow(skinRow, {
      championId,
      championName: CHAMPIONS[championId]?.name.split(',')[0] ?? championId,
      shown: skinIndex,
      teamCss,
      progress,
      onPick: (i, locked) => {
        if (lockedIn) return;
        skinIndex = i;
        if (!locked) wornSkin = i;
        renderSkins();
      },
    });
  };
  const renderSkins = (): void => {
    const chosen = championId && CHAMPIONS[championId];
    if (chosen) {
      const art = champButtons.get(chosen.id)?.querySelector('img')?.src;
      preview.show(chosen, skinIndex, art);
    }
    paintSkins();
  };
  void fetchProgress().then((loaded) => {
    progress = loaded;
    paintSkins();
  });

  const grid = el('div', 'menu-grid');
  const champButtons = new Map<string, HTMLButtonElement>();
  const ABILITY_KEYS: readonly AbilityKey[] = ['Q', 'W', 'E', 'R'];
  for (const c of CHAMPION_LIST) {
    const btn = el('button', 'menu-champ') as HTMLButtonElement;
    const portrait = document.createElement('img');
    portrait.className = 'menu-champ-portrait';
    setPortrait(portrait, c.id, TEAM_TINT[0]);
    portrait.alt = '';
    btn.appendChild(portrait);
    const body = el('div', 'menu-champ-body');
    const [short, ...rest] = c.name.split(',');
    const name = el('div', 'menu-champ-name', short);
    if (rest.length) name.append(el('span', 'menu-champ-title', `,${rest.join(',')}`));
    body.appendChild(name);
    const role = el('div', 'menu-champ-role', c.role);
    role.style.color = ROLE_COLORS[c.role] ?? '#c9d8ae';
    body.appendChild(role);
    body.appendChild(el('div', 'menu-champ-blurb', c.blurb));
    btn.appendChild(body);
    attachTooltip(btn, () => [
      `${c.name} (${c.role})`,
      c.blurb,
      `Passive, ${c.passive.name}: ${c.passive.description}`,
      ...ABILITY_KEYS.map((k) => describeAbility(k, c.abilities[k]).slice(0, 3).join(' ')),
    ]);
    // Locked and free-this-week both need saying, and a locked card names
    // its price rather than just refusing (ADR 0018).
    const standing = standingOf(collection ?? null, c.id);
    if (standing !== 'owned') {
      const line = el('div', `menu-champ-standing${standing === 'rotation' ? ' free' : ''}`);
      line.textContent = standingLine(collection ?? null, c.id);
      body.appendChild(line);
    }
    if (standing === 'locked') btn.classList.add('locked');
    btn.addEventListener('click', () => {
      if (takenSet.has(c.id)) return;
      if (standing === 'locked') {
        const away = matchesAway(collection ?? null, c.id);
        wallNote.textContent =
          `${c.name.split(',')[0]} is not in your collection: ` +
          `${standingLine(collection ?? null, c.id)}` +
          (away > 0
            ? `, about ${away} more won match${away > 1 ? 'es' : ''} away. Recruit it under Champions.`
            : '. You can recruit it now under Champions.');
        return;
      }
      wallNote.textContent = '';
      championId = c.id;
      botId = null;
      skinIndex = 0;
      wornSkin = 0;
      renderSkins();
      for (const [id, b] of champButtons) b.classList.toggle('picked', id === c.id);
      laneFor(c.role, c.name.split(',')[0] ?? c.name);
      lock.disabled = false;
    });
    champButtons.set(c.id, btn);
    grid.appendChild(btn);
  }
  void showPickRanks(champButtons);

  const sigilRow = el('div', 'menu-sigils');
  const sigilButtons = new Map<string, HTMLButtonElement>();
  const syncSigils = (): void => {
    for (const [id, b] of sigilButtons) b.classList.toggle('picked', sigils.includes(id));
  };
  for (const s of SIGIL_LIST) {
    const btn = el('button', 'menu-sigil', s.name) as HTMLButtonElement;
    attachTooltip(btn, () => describeSigil(s));
    btn.addEventListener('click', () => {
      const idx = sigils.indexOf(s.id);
      if (idx !== -1) sigils.splice(idx, 1);
      else {
        sigils.push(s.id);
        if (sigils.length > 2) sigils.shift();
      }
      syncSigils();
    });
    sigilButtons.set(s.id, btn);
    sigilRow.appendChild(btn);
  }
  syncSigils();

  const status = el('div', 'menu-status', '');
  // The wall speaks on its own line: the status is the countdown's and is
  // rewritten twice a second, so a refusal written there is gone before it
  // is read (ADR 0018).
  const wallNote = el('div', 'menu-wall-note', '');
  const lock = el('button', 'menu-btn primary', 'Lock in') as HTMLButtonElement;
  lock.disabled = true;
  lock.addEventListener('click', () => {
    if (!championId || sigils.length !== 2) return;
    lock.disabled = true;
    lock.textContent = 'Locked';
    lockedIn = true;
    renderLanes();
    renderBotsChoice();
    onLock({
      championId,
      sigils: [sigils[0]!, sigils[1]!],
      skin: championId ? skinToPlay(progress, championId, skinIndex, wornSkin) : 0,
      ...(botId !== null ? { botId } : {}),
      lane: heldLane ?? choice.lane,
      ...(practiceBots !== null ? { practiceBots } : {}),
    });
  });

  // Your bots (ADR 0013): a card per bot, its champion's face; picking one
  // brings the bot's champion, sigils and skin and seats the bot, coached.
  let botsBlock: HTMLElement[] = [];
  if (bots && bots.length > 0) {
    const botsGrid = el('div', 'menu-grid');
    for (const b of bots) {
      const btn = el('button', 'menu-champ bot') as HTMLButtonElement;
      btn.appendChild(el('span', 'menu-champ-badge', 'BOT'));
      const portrait = document.createElement('img');
      portrait.className = 'menu-champ-portrait';
      setPortrait(portrait, b.championId, TEAM_TINT[0]);
      portrait.alt = '';
      btn.appendChild(portrait);
      const body = el('div', 'menu-champ-body');
      body.appendChild(el('div', 'menu-champ-name', b.name));
      body.appendChild(el('div', 'menu-champ-role', `Your bot, v${b.version}`));
      const champ = CHAMPION_LIST.find((c) => c.id === b.championId);
      body.appendChild(
        el(
          'div',
          'menu-champ-blurb',
          champ ? `Plays ${champ.name.split(',')[0]}. You coach.` : 'You coach.',
        ),
      );
      btn.appendChild(body);
      btn.addEventListener('click', () => {
        if (takenSet.has(b.championId)) return;
        championId = b.championId;
        botId = b.id;
        skinIndex = b.skin;
        wornSkin = b.skin;
        sigils.splice(0, sigils.length, b.sigils[0], b.sigils[1]);
        syncSigils();
        renderSkins();
        for (const [id, other] of champButtons)
          other.classList.toggle('picked', id === `bot:${b.id}`);
        laneFor(CHAMPIONS[b.championId]?.role ?? null, champ?.name.split(',')[0] ?? null, {
          lanes: b.playbook?.lanes,
        });
        lock.disabled = false;
      });
      champButtons.set(`bot:${b.id}`, btn);
      botsGrid.appendChild(btn);
    }
    botsBlock = [el('div', 'menu-label', 'Your bots (the bot plays, you coach)'), botsGrid];
  }

  // Forge queue: forged cards (own and community) share one builder wired
  // into the same pick, taken, and lock machinery as the roster cards.
  const forgedCard = (
    def: ForgedChampionDef,
    meta: string,
    splash?: string | null,
  ): HTMLButtonElement => {
    const btn = el('button', 'menu-champ') as HTMLButtonElement;
    if (splash) {
      const img = document.createElement('img');
      img.className = 'menu-champ-portrait';
      img.src = `/api/forge/asset/${splash}`;
      img.alt = '';
      btn.appendChild(img);
    } else {
      btn.appendChild(el('div', 'menu-champ-monogram', (def.name[0] ?? '?').toUpperCase()));
    }
    const body = el('div', 'menu-champ-body');
    body.appendChild(el('div', 'menu-champ-name', def.name));
    const role = el('div', 'menu-champ-role', meta);
    role.style.color = ROLE_COLORS[def.role] ?? '#c9d8ae';
    body.appendChild(role);
    body.appendChild(el('div', 'menu-champ-blurb', def.tagline));
    btn.appendChild(body);
    const resolved = resolveForgedChampion(def);
    attachTooltip(btn, () => [
      `${def.name}, ${def.title} (${def.role})`,
      def.tagline,
      `Passive, ${resolved.passive.name}: ${resolved.passive.description}`,
      ...ABILITY_KEYS.map((k) => describeAbility(k, resolved.abilities[k]).slice(0, 3).join(' ')),
    ]);
    btn.addEventListener('click', () => {
      if (takenSet.has(def.id)) return;
      championId = def.id;
      botId = null;
      skinIndex = 0;
      wornSkin = 0;
      renderSkins();
      for (const [id, b] of champButtons) b.classList.toggle('picked', id === def.id);
      preview.show(resolved, skinIndex, btn.querySelector('img')?.src);
      laneFor(def.role, def.name);
      lock.disabled = false;
    });
    champButtons.set(def.id, btn);
    return btn;
  };

  let forgedBlock: HTMLElement[] = [];
  if (forged && forged.length > 0) {
    const forgedGrid = el('div', 'menu-grid');
    for (const f of forged) forgedGrid.appendChild(forgedCard(f.def, f.def.role, f.splash));
    forgedBlock = [el('div', 'menu-label', 'Your forged champions'), forgedGrid];
  }

  // The community tab (plan-forge phase 7): every shared champion, popular
  // first (the server's order), your liked ones pinned in front, and a
  // search over names and creators.
  let communityBlock: HTMLElement[] = [];
  if (community && community.length > 0) {
    const communityGrid = el('div', 'menu-grid');
    const searchBox = el('input', 'menu-input') as HTMLInputElement;
    searchBox.placeholder = 'Search shared champions or creators';
    const renderCommunity = (): void => {
      communityGrid.textContent = '';
      const needle = searchBox.value.trim().toLowerCase();
      const list = community
        .filter(
          (c) =>
            needle === '' ||
            c.def.name.toLowerCase().includes(needle) ||
            c.creator.toLowerCase().includes(needle),
        )
        // Stable, so the server's popular order holds within each half.
        .sort((a, b) => Number(b.likedByMe) - Number(a.likedByMe));
      for (const c of list) {
        communityGrid.appendChild(
          forgedCard(c.def, `${c.def.role}, by ${c.creator} (${c.likes} likes)`, c.splash),
        );
      }
    };
    searchBox.addEventListener('input', renderCommunity);
    renderCommunity();
    communityBlock = [
      el('div', 'menu-label', 'Community champions (popular first, your liked ones pinned)'),
      searchBox,
      communityGrid,
    ];
  }

  const toolbar = el('div', 'pick-roster');
  const filter = el('select', '');
  filter.setAttribute('aria-label', 'Filter champions by role');
  filter.add(new Option('All roles', ''));
  for (const role of new Set(CHAMPION_LIST.map((c) => c.role))) filter.add(new Option(role, role));
  const matchesRole = (c: (typeof CHAMPION_LIST)[number]) =>
    !filter.value || c.role === filter.value;
  filter.onchange = () => {
    wallNote.textContent = '';
    for (const c of CHAMPION_LIST) champButtons.get(c.id)!.hidden = !matchesRole(c);
  };
  toolbar.append(el('div', 'menu-label', 'Pick your champion'), filter);

  const randomBtn = el('button', 'menu-btn', 'Random champion');
  randomBtn.addEventListener('click', () => {
    const free = CHAMPION_LIST.filter(
      (c) => matchesRole(c) && !takenSet.has(c.id) && playable(collection ?? null, c.id),
    );
    const pick = free[Math.floor(Math.random() * free.length)];
    if (pick) champButtons.get(pick.id)?.click();
    else wallNote.textContent = 'No available champions for this role. Try another role.';
  });

  // Full-width layout: the champion cards own the screen; team rosters,
  // skins, sigils, and the lock live in a side rail.
  const layout = el('div', 'menu-select-layout');
  const main = el('div', 'menu-select-main');
  const side = el('div', 'menu-select-side');
  const champPane = el('div', 'menu-pane');
  champPane.append(toolbar, wallNote, grid);
  champPane.append(...forgedBlock, ...communityBlock, randomBtn);
  if (botsBlock.length > 0) {
    // Your bots on their own tab (ADR 0013); the pick machinery is shared,
    // so a card picked on one tab unpicks the other's.
    const botsPane = el('div', 'menu-pane');
    botsPane.append(...botsBlock);
    botsPane.hidden = true;
    const tabs = el('div', 'menu-tabs');
    const panes: [HTMLElement, HTMLElement][] = [];
    const tab = (label: string, pane: HTMLElement): HTMLElement => {
      const b = el('button', 'menu-tab', label);
      b.addEventListener('click', () => {
        for (const [t, p] of panes) {
          t.classList.toggle('on', t === b);
          p.hidden = p !== pane;
        }
      });
      panes.push([b, pane]);
      tabs.appendChild(b);
      return b;
    };
    tab('Champions', champPane).classList.add('on');
    tab(`Your bots (${bots?.length ?? 0})`, botsPane);
    main.append(tabs, champPane, botsPane);
  } else {
    main.append(champPane);
  }
  // The rail in blocks, so a phone held sideways can lift the lanes to its
  // top and pin the actions to its foot (the landscape rule above).
  if (teamsBox) side.appendChild(teamsBox);
  const laneBlock = el('div', 'menu-lane-block');
  laneBlock.append(el('div', 'menu-label', 'Your lane'), laneRow, laneNote);
  if (practiceBots !== null) {
    laneBlock.append(el('div', 'menu-label', PRACTICE_BOTS_LABEL), botsChoiceRow);
  }
  // The sigils before the skin: they change the match, the skin does not,
  // and on a phone held sideways only the first rows of the rail show.
  const looks = el('div', 'menu-select-looks');
  looks.append(
    el('div', 'menu-label', 'Pick two sigils (first on D, second on F)'),
    sigilRow,
    skinLabel,
    skinRow,
  );
  const actions = el('div', 'menu-select-actions');
  actions.append(lock, status);
  if (onBack) {
    const back = el('button', 'menu-btn', 'Back');
    back.addEventListener('click', onBack);
    actions.appendChild(back);
  }
  side.append(laneBlock, looks, actions);
  layout.append(main, preview.panel, side);
  card.appendChild(layout);

  let timer: number | null = null;
  if (deadline !== null) {
    const update = (): void => {
      const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      status.textContent = `${status.dataset.locked ?? ''} Auto-lock in ${left}s`;
    };
    update();
    timer = window.setInterval(update, 500);
  }

  // "Play it now" (src/game/wear_next.ts): the select opens on that champion
  // in its new skin.
  const wear = takeWear();
  if (wear) {
    champButtons.get(wear.championId)?.click();
    if (championId === wear.championId) {
      skinIndex = wornSkin = wear.skin;
      renderSkins();
    }
  }

  return {
    setLocked(locked, total, taken) {
      status.dataset.locked = `${locked}/${total} locked.`;
      if (deadline === null) status.textContent = `${locked}/${total} locked.`;
      if (taken) {
        takenSet = new Set(taken.filter((id) => id !== championId));
        for (const [id, b] of champButtons) {
          // A bot card is taken when its champion is.
          const champ = id.startsWith('bot:')
            ? (bots?.find((x) => `bot:${x.id}` === id)?.championId ?? id)
            : id;
          const isTaken = takenSet.has(champ);
          b.style.opacity = isTaken ? '0.35' : '';
          b.style.pointerEvents = isTaken ? 'none' : '';
        }
      }
    },
    setClaims(next) {
      claims = next;
      const own = claims.find((c) => c.seat === self)?.lane ?? null;
      if (lockedIn) {
        // Past Lock in the server's word is the seat's lane.
        if (own !== null) choice = { lane: own, chosen: true };
        if (heldLane !== null && own !== null) heldLane = own;
      } else {
        choice = reconcile(choice, role, beside(), own);
        if (heldBot) heldLane = botLane(heldBot.lanes, role, beside());
      }
      renderLanes();
    },
    remove() {
      if (timer !== null) window.clearInterval(timer);
      preview.dispose();
      hideTooltip();
      root.remove();
    },
  };
}

// Resolves when the player dismisses the notice; the caller decides what
// "back to menu" means (no reload: the app routes on the same page now).
// The browser's Back dismisses it too: it is a layer (src/game/nav.ts).
// `button` names the way out: a Guest's leads back to the landing.
export function showNotice(
  container: HTMLElement,
  title: string,
  body: string,
  button = 'Back to menu',
): Promise<void> {
  return new Promise((resolve) => {
    const { root, card } = screen(container);
    card.append(el('h1', 'menu-title', title), el('p', 'menu-sub', body));
    const dismiss = (): void => {
      root.remove();
      frame.closed();
      resolve();
    };
    const back = el('button', 'menu-btn primary', button);
    back.addEventListener('click', dismiss);
    card.appendChild(back);
    const frame = appNav().push('notice', dismiss);
  });
}
