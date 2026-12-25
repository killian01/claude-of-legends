// The in-game HUD: ability and sigil bar with cooldowns, hp/mana/xp, status
// chips, gold and clock, keybind hints, inventory, the shop (P), the
// scoreboard (Tab), kill feed, chat and pings, announcements, death and end
// screens, and the Escape menu. Reads the world through IWorld only; content
// data (items, sigils, champions) is data-as-code it may read directly.

import './armory.css';
import { announceVoice } from '../game/announcer';
import type { PostMatchAction } from '../game/flow';
import { requestGameFullscreen, toggleGameFullscreen } from '../game/fullscreen';
import { readLobby, rememberLobby, tabStore } from '../game/lobby_memory';
import { pointOnStage, rectOnStage, stageSizeOf } from '../game/match_stage';
import type { MatchCover } from '../game/practice_clock';
import { activeRecast } from '../game/recast';
import { type LockAnswer, type ScreenRect, turnWallUp, wallFallback } from '../game/rotated_view';
import { seatCasts } from '../game/seat_casts';
import { getSettings, updateSettings } from '../game/settings';
import { playSfx } from '../game/sfx';
import type { CastTouch } from '../game/touch';
import {
  effectiveUiScale,
  followThumbScale,
  followUiScale,
  SETTINGS_EVENT,
} from '../game/ui_scale';
import type { HitNote } from '../net/combat_notes';
import type { FrayResult, FrayStart } from '../net/fray_wire';
import type { PointsReason, ResumedPoints } from '../net/protocol';
import { ownGraceFloor, type RoyaleNote } from '../net/royale_client';
import type { RoyaleResult } from '../net/royale_wire';
import { QUICK_CHAT } from '../net/social';
import type { SoloCrestAward } from '../net/solo_crests';
import { trackAgain } from '../net/stats';
import { aspectColor, WRATH_COLOR } from '../render/aspect_colors';
import { championPortraitUrl } from '../render/portraits';
import type { Status } from '../sim/combat/status';
import { CAMPS } from '../sim/content/camps';
import { CHAMPIONS } from '../sim/content/champions';
import { ITEM_PASSIVES, isFray } from '../sim/content/item_passives';
import {
  CONSUMABLE_LIST,
  DRAUGHT_CARRY,
  effectiveItemCost,
  ITEM_LIST,
  ITEMS,
  mayCarryDraught,
} from '../sim/content/items';
import { ASPECT_IDS, type AspectId, CREATURES } from '../sim/content/rings';
import { SIGILS } from '../sim/content/sigils';
import { draughtLeft } from '../sim/draught';
import type { FavorStacks } from '../sim/favors';
import { withinFountain } from '../sim/fountain';
import type { RingClock } from '../sim/rings';
import type { RoyaleVariant } from '../sim/royale/types';
import {
  BASIC_MAX_RANK,
  effectiveRank,
  MAX_LEVEL,
  ULT_MAX_RANK,
  ULT_RANK_LEVELS,
  xpForNext,
} from '../sim/stats';
import { BOON_DAMAGE_PER_STACK } from '../sim/team_buffs';
import { otherTeam } from '../sim/teams';
import type { AbilityKey, TeamId, Vec2 } from '../sim/types';
import type { Unit } from '../sim/unit';
import type { IWorld } from '../world_api';
import { abilityIconUrl, passiveIconUrl, sigilIconUrl } from './ability_icons';
import { Allies } from './allies';
import { AnnounceLine } from './announce_line';
import {
  type CardPlace,
  cardBoxes,
  cardPlaceCss,
  frameBox,
  keptUnits,
  placeCard,
  type UnitEye,
  unitBox,
} from './card_place';
import { setPortrait } from './champion_art';
import { chargeFace } from './charge_face';
import {
  AuraWatch,
  answered,
  boonChipFace,
  type ChipFace,
  favorChipFace,
  graceWaitChip,
  onePerKind,
  statusChip,
  statusKey,
  wrathChipFace,
} from './chip_text';
import { seatShops } from './coach_bar';
import { COMBAT_HUD_CSS } from './combat_hud';
import { mountCommunity, playerLink } from './community';
import { COMPACT_ROW_GAP, COMPACT_SCALE, compactTapsCss } from './compact_taps';
import { abilityDuration, paintCooldown } from './cooldown_dial';
import { setHidden, setText } from './dom_write';
import { type DuelCall, meter } from './duel_feedback';
import { type CastPulse, DUEL_CSS, DuelView, lightSlot } from './duel_view';
import { fillEndScreen } from './end_screen';
import {
  buildFeedbackBox,
  FEEDBACK_ASK,
  type FeedbackBox,
  type FeedbackWhere,
  NUDGE_START,
  type NudgeState,
  nudgeCall,
  nudgeVisible,
  stepNudge,
} from './feedback_box';
import {
  hideGuide,
  hideSteps,
  STEPS_HIDE,
  STEPS_TITLE,
  type StepsInput,
  type StepsState,
  type StepsView,
  showMatchStep,
  stepLine,
  stepSteps,
  stepsFinished,
  stepsStart,
} from './first_steps';
import { FRAY_BADGE_CSS, FRAY_ITEM, frayBadge } from './fray_badge';
import {
  feedTopUnderHints,
  type HintsClock,
  hintsCovered,
  hintsHold,
  hintsStart,
  stepHints,
} from './hints_fade';
import { HudHealthBar } from './hud_health';
import { keyed } from './keyed';
import { buildLadderBox, type LadderBox } from './ladder_box';
import {
  closeLaneCard,
  type GuideMode,
  LANE_CARD_START,
  type LaneCardState,
  type LaneGuide,
  laneCall,
  laneCardAhead,
  laneCardOnReturn,
  laneCardVisible,
  stepGuide,
  stepLaneCard,
} from './lane_guide';
import { matchHonors } from './match_honors';
import { championComboStep, OPENING_LEARNED } from './opening_duel';
import {
  barOverShop,
  closesAfterBuy,
  closesForMove,
  openingShop,
  openingShopLine,
  SHOP_CALL_LINE,
  shopAsideLine,
  shopCallOn,
  shopHeightOverBar,
} from './opening_shop';
import { packChip } from './pack_chip';
import { resultHero } from './result_hero';
import { skinRewardBar } from './skin_reward';
import { HIDE_ARM_S, type HideArm, pressHide, STEPS_HIDE_SURE } from './steps_hide';
import { thumbClusterCss } from './thumb_cluster';

interface ChipLook {
  border: string;
  color: string;
  background: string;
}

import {
  describeAbility,
  describeItem,
  describeSigil,
  escapeAuthored,
  statLabel,
} from './describe';
import { fiveBackLine, fiveShopLine } from './five_wait';
import { FrayHud } from './fray_hud';
import { iconDataUrl, itemIconUrl } from './icons';
import { DISCORD } from './links';
import { MultikillLadder, type MultikillLook, multikillLook } from './multikill';
import {
  creatureName,
  favorChips,
  favorClaimText,
  nextObjective,
  objectiveLine,
  wrathChipText,
} from './objective_line';
import { fillPauseMenu, pauseWaitLine, settlePauseFocus } from './pause_menu';
import { firstPointsText, pointsWord, popText } from './points_text';
import { foeNear } from './quiet_moment';
import {
  type RangeStepsState,
  rangeStepLine,
  rangeStepsFinished,
  rangeStepsStart,
  stepRangeSteps,
} from './range_steps';
import { BURR_COLOR, burrWashLine } from './royale_burr';
import { ANNOUNCE_FADE_S } from './royale_cards_room';
import { GoalTrack } from './royale_goal';
import { type GoalLineView, goalLineView } from './royale_goal_line';
import { goalLine, goalPopNoteOn } from './royale_goal_lines';
import { RoyaleHud, type RoyaleKill } from './royale_hud';
import {
  ANNOUNCE_TOP_PX,
  ANNOUNCE_Z,
  announceMaxWidthCss,
  COMPACT_ANNOUNCE_TOP_PX,
  COMPACT_STEPS_BY_ALLIES_PX,
  COMPACT_STEPS_H_PX,
  COMPACT_STEPS_LEFT_PX,
  COMPACT_STEPS_RIGHT_PX,
  COMPACT_STEPS_TOP_PX,
  COMPACT_TOAST_FONT_PX,
  COMPACT_UNDER_STEPS_GAP_PX,
  type ScreenBox,
  STEPS_CLEAR_MIDDLE_PX,
  STEPS_LEFT_PX,
  STEPS_MAX_W_PX,
  STEPS_TOP_PX,
  spotCoverMs,
} from './royale_layout';
import { RoyaleLife, SeenChampions } from './royale_life';
import { cardBest, respawnTally, royaleSting } from './royale_result';
import {
  RETURN_GLOBE_HALF_VH,
  RETURN_WASH_GAP_VH,
  RETURN_WASH_PHONE_BOTTOM_PX,
  RETURN_WASH_PHONE_TOP_PX,
  returnAnnounceMaxCss,
  returnGlobeOn,
  returnHint,
  returnWashLeftCss,
  SeatFalls,
} from './royale_return';
import {
  hideRoyaleSteps,
  type RoyaleStepsState,
  royaleStepLine,
  royaleStepShows,
  royaleStepsFinished,
  royaleStepsStart,
  stepRoyaleSteps,
} from './royale_steps';
import { LOOT_EMPTY, LOOT_LABEL, royaleHints, royaleRecap } from './royale_text';
import { renderScoreboardTeam } from './scoreboard_table';
import { SEAT_LINE_MS, type SeatLine, seatLinesPast } from './seat_lines';
import { buildSettingsPanel } from './settings_panel';
import { shopSections } from './shop_sections';
import { suggestedItem } from './shop_suggestion';
import { followShortBar, followShortWindow, shortBarCss, shortWindowCss } from './short_window';
import { unlearnedFace } from './slot_face';
import { rankable } from './slot_tap';
import { SnowLine } from './snow_line';
import { SpellCall } from './spell_call';
import { targetBadge } from './target_badge';
import { TEAM_TINT, teamClass, teamLook } from './team_look';
import { firstWaveIn, TeamScore } from './team_score';
import { attachTooltip, hideTooltip, LONG_PRESS_MS } from './tooltips';
import { TURN_ASK, TURN_LOCK_LINE } from './turn_ask';

const KEY_TINTS: Readonly<Record<string, [string, string]>> = {
  Q: ['#7a2f1f', '#c96a3a'],
  W: ['#1f4a7a', '#3a8ac9'],
  E: ['#2f6a2a', '#5aa53a'],
  R: ['#5a2a7a', '#9a5ac9'],
  D: ['#6a5a1f', '#c9a53a'],
  F: ['#6a5a1f', '#c9a53a'],
};

const KEYS: readonly AbilityKey[] = ['Q', 'W', 'E', 'R'];
// The recall key's mark: a plain house, drawn here.
function recallMark(): SVGSVGElement {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', 'M12 3 2.5 11.5H5.5V21H10.5V15H13.5V21H18.5V11.5H21.5Z');
  svg.appendChild(path);
  return svg;
}

const TEAM_TEXT_COLORS = ['#9dbcf5', '#f5a3a3'];
// How near an enemy minion or champion stands for the first steps to speak
// of it (ui/first_steps.ts): the lane's reach, a little more than a spell's.
const STEPS_MINION_NEAR_M = 14;
const STEPS_CHAMPION_NEAR_M = 11;

function itemInitials(id: string): string {
  return id
    .split('_')
    .map((w) => (w[0] ?? '').toUpperCase())
    .join('');
}

const CSS = `
.hud, .hud * { box-sizing: border-box; }
.hud {
  position: absolute; inset: 0; font-family: system-ui, sans-serif;
  user-select: none; pointer-events: none; color: #d8e6c0; z-index: 6;
}
.hud-bottom {
  position: absolute; left: 50%; bottom: 14px; transform: translateX(-50%);
  display: flex; flex-direction: column; gap: 6px; align-items: center;
}
.hud-statuses { display: flex; gap: 4px; min-height: 24px; justify-content: center; flex-wrap: wrap; }
/* A chip: a short word ("Stun", "Boost", "Airborne"), the whole seconds
   or the number under it (ui/chip_text.ts), as wide as its word. */
.hud-chip {
  position: relative; min-width: 26px; height: 24px; padding: 0 5px; border-radius: 5px; flex: none;
  background: #3d3312; border: 1px solid #8a6d2c; color: #f0dfae;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  font-size: 9.5px; font-weight: 800; line-height: 1; pointer-events: auto; cursor: default;
  white-space: nowrap;
}
.hud-chip-sub { font-size: 8px; font-weight: 700; opacity: 0.9; margin-top: 1px; }
/* A phone draws the bottom block scaled down: the words keep a size to
   read there. */
.hud.compact .hud-chip { height: 30px; font-size: 13px; padding: 0 6px; }
.hud.compact .hud-chip-sub { font-size: 10.5px; }
.hud-chip-tip {
  display: none; position: absolute; bottom: 30px; left: 50%; transform: translateX(-50%);
  white-space: nowrap; background: #14190d; border: 1px solid #6e5a24; color: #e8dfb4;
  font-size: 11px; font-weight: 600; padding: 4px 8px; border-radius: 4px;
  pointer-events: none; z-index: 20;
}
.hud-chip:hover .hud-chip-tip, .hud-chip.vhover .hud-chip-tip { display: block; }
.hud-meta { font-size: 12px; text-shadow: 0 1px 2px #000; }
.hud-main { display: flex; align-items: center; gap: 10px; }
.hud-level {
  width: 46px; height: 46px; border-radius: 50%; flex: none;
  background: radial-gradient(circle at 35% 30%, #2c3d1e, #131c0c 75%);
  border: 2px solid #b89b3e; color: #f2e6b8;
  display: flex; align-items: center; justify-content: center;
  font-size: 20px; font-weight: 800; text-shadow: 0 1px 3px #000;
  pointer-events: auto;
}
.hud-level.pop { animation: hud-level-pop 0.7s ease-out; }
@keyframes hud-level-pop {
  0% { transform: scale(1); box-shadow: 0 0 0 rgba(232, 200, 98, 0); }
  35% { transform: scale(1.35); box-shadow: 0 0 22px rgba(232, 200, 98, 0.9); }
  100% { transform: scale(1); box-shadow: 0 0 0 rgba(232, 200, 98, 0); }
}
.hud-gold {
  display: flex; align-items: center; gap: 6px; flex: none; min-width: 72px;
  font-size: 16px; font-weight: 800; color: #ffd94a; text-shadow: 0 1px 3px #000;
  pointer-events: auto;
}
.hud-coin {
  width: 14px; height: 14px; border-radius: 50%; flex: none;
  background: radial-gradient(circle at 35% 30%, #ffe9a0, #b8860b 80%);
  border: 1px solid #7a5a10;
}
.hud-bars { width: 240px; display: flex; flex-direction: column; gap: 3px; }
.hud-bar { position: relative; height: 12px; border-radius: 3px; background: #10160c; overflow: hidden; }
.hud-bar-shield { position: absolute; top: 0; bottom: 0; background: rgba(223, 233, 242, 0.88); }
.hud-bar-overflow { position: absolute; right: 0; top: 0; height: 2px; background: #c7f5ff; }
.hud-bar-damage { position: absolute; inset: 0; transform-origin: left; background: #f1a253; }
.hud-bar.flash { animation: hud-mana-flash 0.4s ease-out 2; }
@keyframes hud-mana-flash {
  0% { filter: brightness(1); }
  40% { filter: brightness(2.1); box-shadow: inset 0 0 12px rgba(150, 195, 255, 0.9); }
  100% { filter: brightness(1); }
}
.hud-bar-fill { position: absolute; inset: 0; transform-origin: left; }
.hud-bar-text { position: absolute; inset: 0; text-align: center; font-size: 9px; line-height: 12px; color: #fff; text-shadow: 0 1px 2px #000; }
.hud-slots { display: flex; gap: 6px; pointer-events: auto; }
.hud-slot {
  position: relative; width: 46px; height: 46px; border-radius: 6px;
  background: #1d2a14; border: 1px solid #466030; color: #d8e6c0;
  display: flex; align-items: center; justify-content: center;
  font-size: 19px; font-weight: 700;
}
.hud-slot.nomana { border-color: #27436e; color: #6f8cb8; }
.hud-slot.nomana { filter: saturate(0.35) brightness(0.75); }
/* A battle royale's first fight: the ready spells glow until one is cast
   (ui/spell_call.ts). */
.hud-slot.call {
  border-color: #e8c862; box-shadow: 0 0 0 2px rgba(232, 200, 98, 0.55), 0 0 14px #e8c862;
  animation: hud-call-pulse 0.6s ease-in-out infinite alternate;
}
@keyframes hud-call-pulse { from { filter: brightness(0.95); } to { filter: brightness(1.35); } }
@media (prefers-reduced-motion: reduce) { .hud-slot.call { animation: none; } }
/* A spell is being aimed from this slot. */
.hud-slot.unlearned::before {
  content: ''; position: absolute; inset: 0; border-radius: inherit; pointer-events: none;
  background: rgba(12, 16, 10, 0.5); backdrop-filter: grayscale(1);
}
.hud-slot.armed { border-color: #5fb8e8; box-shadow: 0 0 10px rgba(95, 184, 232, 0.75); }
/* The passive: smaller and rounder than the castable keys, aligned to the
   bottom of the row, so it reads as innate rather than as a sixth button. */
.hud-slot.passive {
  width: 34px; height: 34px; border-radius: 50%; align-self: flex-end;
  border-color: #8a6d2c;
}
/* The recall's key (desktop): a house on a slot like the spells', gold
   while a first step names it. */
.hud-slot.recall { cursor: pointer; border-color: #6e5a24; }
.hud-slot.recall svg { width: 24px; height: 24px; fill: #e8dfb4; }
.hud-slot.recall:hover { border-color: #c9a84a; }
.hud-slot.recall.hint { border-color: #ffd94a;
  animation: hud-recall-hint 0.9s ease-in-out infinite alternate; }
@keyframes hud-recall-hint {
  from { box-shadow: 0 0 0 1px #ffd94a, 0 0 6px rgba(255, 217, 74, 0.3); }
  to { box-shadow: 0 0 0 2px #ffd94a, 0 0 18px rgba(255, 217, 74, 0.75); }
}
.hud-slot-key {
  position: absolute; right: 3px; top: 1px;
  font-size: 11px; font-weight: 800; color: #f2f6e4; text-shadow: 0 1px 3px #000;
}
.hud-slot-cd {
  position: absolute; inset: 0; border-radius: inherit; background: rgba(0,0,0,0.72);
  color: #fff; display: flex; align-items: center; justify-content: center;
  font-size: 15px; font-weight: 600;
}
/* The count of a spell cast from charges, in the corner the key leaves. */
.hud-slot-charges {
  position: absolute; left: 2px; top: 2px; min-width: 15px; height: 15px; padding: 0 3px;
  border-radius: 8px; background: rgba(20, 32, 12, 0.88); border: 1px solid #b89b3e;
  color: #f2e6b0; font-size: 11px; font-weight: 800; line-height: 13px;
  display: flex; align-items: center; justify-content: center; z-index: 1;
}
.hud-slot-pips {
  position: absolute; left: 3px; right: 3px; bottom: 2px;
  display: flex; gap: 2px; justify-content: center;
}
.hud-slot-pip {
  width: 5px; height: 5px; border-radius: 1px;
  background: #2c3d1e; border: 1px solid #466030;
}
.hud-slot-pip.on { background: #e8c862; border-color: #b89b3e; }
.hud-slot-up {
  position: absolute; left: 50%; top: -20px; transform: translateX(-50%);
  width: 18px; height: 18px; border-radius: 4px; cursor: pointer;
  background: #b89b3e; color: #14200c; border: 1px solid #e8c862;
  font-size: 14px; font-weight: 800; line-height: 16px; text-align: center;
  animation: hud-up-pulse 1s ease-in-out infinite alternate;
}
@keyframes hud-up-pulse { from { filter: brightness(0.85); } to { filter: brightness(1.25); } }
.hud-inv { display: flex; gap: 4px; pointer-events: auto; }
.hud-inv-slot {
  width: 30px; height: 30px; border-radius: 4px; background: #17210f;
  border: 1px solid #3a4f28; color: #c9d8ae; font-size: 10px; font-weight: 700;
  display: flex; align-items: center; justify-content: center;
}
.hud-inv-slot.waiting { opacity: 0.45; filter: grayscale(1); }
.hud-hints {
  position: absolute; left: 12px; bottom: 12px; font-size: 10px; color: #93a87c;
  text-shadow: 0 1px 2px #000; max-width: 240px; line-height: 1.6;
}
/* The shop reads as a carved war-chest lid: a bronze outer frame, a moss-dark
   field inside it, and gold reserved for what costs or grants gold. Tier is
   carried by the card frame itself so a glance sorts components from
   legendaries without reading a word. */
.hud-shop {
  position: absolute; left: 50%; top: calc(4 * var(--vh, 1vh)); transform: translateX(-50%);
  width: min(1180px, calc(100 * var(--vw, 1vw) - 220px)); min-width: 700px;
  max-height: calc(88 * var(--vh, 1vh));
  background:
    linear-gradient(180deg, rgba(34, 47, 22, 0.98) 0%, rgba(14, 20, 9, 0.985) 130px),
    radial-gradient(120% 80% at 50% 0%, rgba(110, 143, 74, 0.16), transparent 60%),
    rgba(11, 16, 7, 0.985);
  border: 2px solid #6e5a24; border-radius: 12px;
  box-shadow:
    0 0 0 1px rgba(184, 155, 62, 0.5),
    inset 0 0 0 1px rgba(184, 155, 62, 0.22),
    inset 0 1px 0 rgba(232, 200, 98, 0.28),
    inset 0 0 70px rgba(0, 0, 0, 0.75),
    0 22px 60px rgba(0, 0, 0, 0.72);
  display: none; flex-direction: column; pointer-events: auto; z-index: 12;
  overflow: hidden;
}
.hud-shop.open { display: flex; }
/* A skill point waits: its + on the spell bar shows above the shop, and the
   shop ends over the bar (ui/opening_shop.ts barOverShop). */
.hud.bar-over-shop .hud-bottom { z-index: 13; }
.hud.bar-over-shop .hud-shop { max-height: var(--shop-over-bar, calc(88 * var(--vh, 1vh))); }
/* Corner studs, the cheapest way to make a panel read as forged metal. */
.hud-shop::before, .hud-shop::after {
  content: ''; position: absolute; top: 7px; width: 7px; height: 7px; border-radius: 50%;
  background: radial-gradient(circle at 35% 30%, #f0dfae, #6e5a24 80%);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.8);
}
.hud-shop::before { left: 8px; }
.hud-shop::after { right: 8px; }
.hud-shop-head {
  flex: none; display: flex; align-items: center; gap: 16px;
  padding: 12px 22px 11px;
  background: linear-gradient(180deg, rgba(59, 78, 34, 0.55), rgba(20, 28, 12, 0));
  border-bottom: 2px solid #3a4f28;
  box-shadow: 0 1px 0 rgba(184, 155, 62, 0.35), 0 6px 16px rgba(0, 0, 0, 0.45);
}
.hud-shop-head h3 {
  margin: 0; font-size: 19px; font-weight: 800; letter-spacing: 3px;
  text-transform: uppercase; color: #f0dfae; text-shadow: 0 2px 4px rgba(0, 0, 0, 0.8);
}
.hud-shop-head .hud-gold { font-size: 18px; }
.hud-shop-status { font-size: 11.5px; color: #93a87c; flex: 1; }
.hud-shop-close {
  pointer-events: auto; border: 1px solid #6e5a24; color: #e8dfb4;
  background: linear-gradient(180deg, #33401f, #1a2410);
  border-radius: 6px; font-size: 12px; font-weight: 700; padding: 6px 14px; cursor: pointer;
  letter-spacing: 0.5px;
}
.hud-shop-close:hover { border-color: #e8c862; color: #fff3cf; }
.hud-shop-body { display: flex; min-height: 0; }
.hud-shop-grid { flex: 1; overflow-y: auto; padding: 12px 18px 18px; }
/* Section headings stay pinned while the list scrolls: the grid is twice the
   pane tall, so the tier you are looking at should always name itself. */
.hud-shop-grid h4 {
  position: sticky; top: -12px; z-index: 2;
  display: flex; align-items: center; gap: 10px;
  margin: 18px -18px 10px; padding: 10px 18px 8px;
  background: linear-gradient(180deg, #131c0b 0, #131c0b 82%, rgba(19, 28, 11, 0));
  font-size: 11.5px; letter-spacing: 2px;
  color: #b6cc92; text-transform: uppercase; font-weight: 700;
}
.hud-shop-grid h4:first-child { margin-top: -10px; }
.hud-shop-grid h4::before {
  content: ''; width: 7px; height: 7px; flex: none; transform: rotate(45deg);
  background: #b89b3e; box-shadow: 0 0 6px rgba(232, 200, 98, 0.5);
}
.hud-shop-grid h4::after {
  content: ''; flex: 1; height: 1px;
  background: linear-gradient(90deg, rgba(184, 155, 62, 0.55), rgba(184, 155, 62, 0));
}
/* Scrollbars in the game's tones, both panes. Chrome ignores the
   ::-webkit-scrollbar rules on any element that also sets scrollbar-width,
   so the standard properties are kept for Firefox only. */
@supports not selector(::-webkit-scrollbar) {
  .hud-shop-grid, .hud-shop-detail { scrollbar-width: thin; scrollbar-color: #6e5a24 #10160c; }
}
.hud-shop-grid::-webkit-scrollbar, .hud-shop-detail::-webkit-scrollbar { width: 12px; }
.hud-shop-grid::-webkit-scrollbar-track, .hud-shop-detail::-webkit-scrollbar-track {
  background: #10160c; border-left: 1px solid #2c3d1e;
}
.hud-shop-grid::-webkit-scrollbar-thumb, .hud-shop-detail::-webkit-scrollbar-thumb {
  border-radius: 6px; border: 2px solid #10160c;
  background: linear-gradient(180deg, #7d6a2c, #46592c);
}
.hud-shop-grid::-webkit-scrollbar-thumb:hover, .hud-shop-detail::-webkit-scrollbar-thumb:hover {
  background: linear-gradient(180deg, #e8c862, #6e8f4a);
}
.hud-cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(146px, 1fr)); gap: 10px; }
.hud-card {
  position: relative; display: flex; flex-direction: column; align-items: center; gap: 5px;
  background: linear-gradient(180deg, #26341a, #151f0d);
  border: 1px solid #3a4f28; border-radius: 8px;
  box-shadow: inset 0 1px 0 rgba(216, 230, 192, 0.12), 0 2px 6px rgba(0, 0, 0, 0.5);
  color: #d8e6c0; padding: 10px 6px 8px; cursor: pointer; font-size: 12px; text-align: center;
  transition: transform 0.09s ease, border-color 0.12s ease, box-shadow 0.12s ease;
}
/* Tier frames: stone, silver, gold. */
.hud-card.tier1 { border-color: #4a5c34; }
.hud-card.tier2 { border-color: #5f7b8c; }
.hud-card.tier3 { border-color: #8d7530; background: linear-gradient(180deg, #33361a, #1a1c0c); }
.hud-card:hover {
  transform: translateY(-2px); border-color: #a8c078;
  box-shadow: inset 0 1px 0 rgba(216, 230, 192, 0.18), 0 6px 14px rgba(0, 0, 0, 0.6);
}
.hud-card.sel {
  border-color: #e8c862;
  box-shadow: 0 0 0 1px #e8c862, 0 0 16px rgba(232, 200, 98, 0.45), inset 0 1px 0 rgba(255, 243, 207, 0.25);
}
.hud-card.cant { opacity: 0.42; }
/* The item that suits the champion (ui/shop_suggestion.ts): it glows under
   a gold tag, affordable or not, so a newcomer knows what to buy or to
   save for. */
.hud-card.suggested { border-color: #ffd94a;
  animation: hud-suggest-glow 1.6s ease-in-out infinite alternate; }
.hud-card.suggested::before {
  content: 'Suggested'; position: absolute; top: -9px; left: 50%; transform: translateX(-50%);
  z-index: 2; padding: 1px 7px; border-radius: 999px; white-space: nowrap;
  background: #ffd94a; color: #241a08; font-size: 9.5px; font-weight: 800;
  letter-spacing: 0.6px; text-transform: uppercase;
}
.hud-card.suggested.cant { opacity: 0.8; }
@keyframes hud-suggest-glow {
  from { box-shadow: 0 0 0 2px #ffd94a, 0 0 8px rgba(255, 217, 74, 0.3); }
  to { box-shadow: 0 0 0 2px #ffd94a, 0 0 24px rgba(255, 217, 74, 0.7); }
}
.hud-card img { border-radius: 5px; box-shadow: 0 2px 6px rgba(0, 0, 0, 0.6); }
.hud-card-name { line-height: 1.25; font-weight: 600; color: #e4f0cc; }
.hud-card-cost {
  color: #ffd94a; font-weight: 800; font-size: 12.5px; letter-spacing: 0.5px;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.8);
}
.hud-card-own {
  position: absolute; top: 4px; right: 4px; background: #2f6a2a; color: #e8f5c8;
  border: 1px solid #58d84e; border-radius: 4px; font-size: 9px; font-weight: 800; padding: 0 4px;
}
.hud-card-recipe {
  display: flex; gap: 4px; justify-content: center; min-height: 22px; align-items: center;
}
.hud-card-recipe img { width: 20px; height: 20px; border-radius: 4px; opacity: 0.92; }
.hud-shop-detail {
  flex: none; width: 340px; border-left: 2px solid #3a4f28;
  background: linear-gradient(180deg, rgba(30, 41, 19, 0.75), rgba(10, 15, 6, 0.75));
  box-shadow: inset 1px 0 0 rgba(184, 155, 62, 0.28);
  padding: 16px; overflow-y: auto; font-size: 12.5px;
}
.hud-detail-head {
  display: flex; align-items: center; gap: 12px; margin-bottom: 10px;
  padding-bottom: 10px; border-bottom: 1px solid #2c3d1e;
}
.hud-detail-head img { border-radius: 7px; box-shadow: 0 3px 10px rgba(0, 0, 0, 0.7); }
.hud-detail-name { font-size: 17px; font-weight: 800; color: #f2ffd9; letter-spacing: 0.3px; }
.hud-detail-tier { font-size: 10px; color: #93a87c; letter-spacing: 1.5px; text-transform: uppercase; }
.hud-detail-stats { color: #c3dba0; margin-bottom: 12px; line-height: 1.6; }
.hud-detail-passive {
  margin: 0 0 12px; padding: 7px 10px; border-left: 3px solid #ff9a4a; border-radius: 0 6px 6px 0;
  background: #ff9a4a1c; color: #f3e6d0; line-height: 1.45;
}
.hud-detail-passive .name { color: #ffc078; font-weight: 800; letter-spacing: 0.4px; }
.hud-build-label {
  font-size: 10px; color: #b6cc92; margin: 12px 0 6px;
  text-transform: uppercase; letter-spacing: 1.6px; font-weight: 700;
}
.hud-build-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.hud-build-row .op { color: #93a87c; font-weight: 700; }
.hud-build-icon { position: relative; width: 44px; height: 44px; cursor: pointer; }
.hud-build-icon img { width: 44px; height: 44px; border-radius: 5px; border: 2px solid #3a4f28; display: block; }
.hud-build-icon.owned img { border-color: #58d84e; }
.hud-build-icon .tick {
  position: absolute; right: -3px; bottom: -3px; width: 12px; height: 12px;
  border-radius: 50%; background: #2f6a2a; color: #e8f5c8; font-size: 9px;
  line-height: 12px; text-align: center; font-weight: 800;
}
.hud-detail-cost {
  margin: 14px 0 4px; padding-top: 12px; border-top: 1px solid #2c3d1e;
}
.hud-detail-cost .pay {
  color: #ffd94a; font-weight: 800; font-size: 17px; text-shadow: 0 1px 3px rgba(0, 0, 0, 0.8);
}
.hud-detail-cost .full { color: #93a87c; font-size: 11px; }
.hud-buy {
  pointer-events: auto; width: 100%; margin-top: 10px; padding: 11px 0; border-radius: 7px;
  border: 1px solid #b89b3e; color: #f7ecc4;
  background: linear-gradient(180deg, #6a5a20, #3a3010);
  box-shadow: inset 0 1px 0 rgba(255, 243, 207, 0.3), 0 3px 10px rgba(0, 0, 0, 0.55);
  font-size: 14px; font-weight: 800; letter-spacing: 1.2px; text-transform: uppercase;
  cursor: pointer;
}
.hud-buy:hover:not(:disabled) {
  background: linear-gradient(180deg, #8a7529, #4b3e14); border-color: #e8c862;
}
.hud-buy:disabled { opacity: 0.45; cursor: default; }
.hud-buy-why { font-size: 10px; color: #c9a08e; margin-top: 4px; text-align: center; }
.hud-detail-empty { color: #93a87c; font-size: 12px; line-height: 1.5; }
.hud-feed {
  position: absolute; top: 12px; left: 12px; display: flex; flex-direction: column;
  gap: 4px; font-size: 12px; text-shadow: 0 1px 2px #000;
}
.hud-feed-entry {
  background: rgba(14, 20, 9, 0.8); border: 1px solid #3a4f28; border-radius: 4px;
  padding: 3px 8px;
}
.hud-chat {
  position: absolute; left: 12px; bottom: 90px; width: 300px; font-size: 12px;
  display: flex; flex-direction: column; gap: 2px;
}
.hud-chat-line { text-shadow: 0 1px 2px #000; background: rgba(10,14,6,0.55); border-radius: 3px; padding: 1px 6px; }
.hud-chat-input {
  pointer-events: auto; width: 100%; padding: 5px 8px; border-radius: 4px;
  border: 1px solid #466030; background: rgba(16, 22, 12, 0.95); color: #d8e6c0;
  font-size: 12px; outline: none; display: none;
}
.hud-announce {
  position: absolute; top: 106px; left: 50%; transform: translateX(-50%);
  font-size: 26px; font-weight: 800; letter-spacing: 1px; color: #f2ffd9;
  text-shadow: 0 2px 8px #000; opacity: 0; transition: opacity 0.3s;
}
/* The line at the start of a match that says the feedback box exists
   (ui/feedback_box.ts): under the announcements, quiet, and a door, so the
   whole of it opens the menu where the box is. */
/* The lane card (ui/lane_guide.ts; ADR 0026) shares the slot and the look,
   and comes first: the seat's lane in gold, and a tap that walks there.
   Both keep clear of a phone's notch, rounded corners and camera cut-out
   (the safe area; zero on a screen without them). */
.hud-nudge, .hud-lane-card {
  position: absolute; top: calc(150px + env(safe-area-inset-top, 0px));
  left: 50%; transform: translateX(-50%);
  display: flex; align-items: center; gap: 10px; pointer-events: auto; cursor: pointer;
  max-width: min(
    520px, calc(90 * var(--vw, 1vw)),
    calc(100 * var(--vw, 1vw) - 16px - 2 * max(env(safe-area-inset-left, 0px), env(safe-area-inset-right, 0px)))
  );
  padding: 8px 10px 8px 14px; border-radius: 10px;
  border: 1px solid #8a7430; background: rgba(30, 26, 12, 0.9); color: #e6dcb8;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.55); text-shadow: none;
  opacity: 0; visibility: hidden; transition: opacity 0.4s, visibility 0.4s;
}
.hud-nudge.on, .hud-lane-card.on { opacity: 1; visibility: visible; }
.hud-nudge:hover, .hud-lane-card:hover { border-color: #c9a84a; }
.hud-nudge-words b, .hud-lane-words b { display: block; font-size: 13px; color: #f2e6c0; }
.hud-nudge-words span, .hud-lane-words span {
  display: block; margin-top: 1px; font-size: 12px; color: #c9bd93;
}
.hud-lane-words b { color: #ffd94a; letter-spacing: 0.6px; text-transform: uppercase; }
.hud-lane-card.still { cursor: default; }
.hud-nudge-close, .hud-lane-close {
  flex: none; width: 26px; height: 26px; border-radius: 50%; cursor: pointer;
  border: 1px solid #6e5a24; background: transparent; color: #c9bd93;
  font-size: 15px; line-height: 1; padding: 0;
}
.hud-nudge-close:hover, .hud-lane-close:hover { color: #fff3cf; border-color: #c9a84a; }
.hud.compact .hud-nudge, .hud.compact .hud-lane-card {
  top: calc(96px + env(safe-area-inset-top, 0px)); padding: 6px 8px 6px 12px;
}
.hud.compact .hud-nudge-words b, .hud.compact .hud-lane-words b { font-size: 12px; }
.hud.compact .hud-nudge-words span, .hud.compact .hud-lane-words span { font-size: 11px; }
/* A single instruction and a button to hide the guide. In 5v5 this
   takes the place of the lane card or the feedback line. */
.hud-steps {
  position: absolute; top: calc(150px + env(safe-area-inset-top, 0px));
  left: 50%; transform: translateX(-50%);
  display: flex; align-items: center; gap: 12px; pointer-events: auto;
  max-width: min(
    560px, calc(92 * var(--vw, 1vw)),
    calc(100 * var(--vw, 1vw) - 16px - 2 * max(env(safe-area-inset-left, 0px), env(safe-area-inset-right, 0px)))
  );
  padding: 9px 10px 9px 14px; border-radius: 10px;
  border: 1px solid #8a7430; border-left: 4px solid #e8c46c;
  background: rgba(12, 16, 26, 0.93); color: #e6dcb8;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.55); text-shadow: none;
  opacity: 0; visibility: hidden; transition: opacity 0.4s, visibility 0.4s, top 0.3s;
}
.hud-steps.on { opacity: 1; visibility: visible; }
.hud-steps.below { top: calc(206px + env(safe-area-inset-top, 0px)); }
.hud-steps-words b { display: block; font-size: 10.5px; font-weight: 800; letter-spacing: 1.4px;
  text-transform: uppercase; color: #c9a84a; }
.hud-steps-words span { display: block; margin-top: 2px; font-size: 14px; font-weight: 600;
  line-height: 1.35; color: #f2e6c0; }
.hud-steps-hide {
  flex: none; padding: 5px 10px; border-radius: 999px; cursor: pointer; white-space: nowrap;
  border: 1px solid #6e5a24; background: transparent; color: #c9bd93;
  font-size: 11px; font-weight: 700;
}
.hud-steps-hide:hover { color: #fff3cf; border-color: #c9a84a; }
.hud.overlay-open .hud-steps { visibility: hidden; }
/* The multikill spotlight: bigger than an announcement because it is the
   rarest thing the game says. Scales in from just under full size, and the
   pentakill takes the room the quadrakill does not. */
.hud-spot {
  position: absolute; top: 148px; left: 50%; transform: translateX(-50%) scale(0.82);
  font-size: 54px; font-weight: 900; letter-spacing: 4px; white-space: nowrap;
  text-shadow: 0 3px 18px #000, 0 0 32px currentColor;
  opacity: 0; transition: opacity 0.22s ease-out, transform 0.22s ease-out;
}
.hud-spot.on { opacity: 1; transform: translateX(-50%) scale(1); }
.hud-spot.top { font-size: 74px; letter-spacing: 7px; }
/* The call stands where the first steps' card does (148 and 150 px down a
   desktop, 96 on a phone over its 60 to 102): the card steps aside from its
   first frame to the end of its fade (ui/royale_layout.ts spotCoverMs). The battle
   royale's own call does the same (ui/royale_hud_moments.ts br-spotting). */
.hud.spotting:not(.royale) .hud-steps { visibility: hidden; opacity: 0; transition: none; }
.hud-toast {
  position: absolute; bottom: 196px; left: 50%; transform: translateX(-50%);
  background: rgba(61, 23, 16, 0.95); border: 1px solid #a05040; border-radius: 6px;
  color: #f5c9c0; font-size: 12px; padding: 6px 12px; opacity: 0; transition: opacity 0.25s;
  width: max-content; max-width: calc(90 * var(--vw, 1vw)); text-align: center;
  /* Over the shop: a spell key refused or a buy refused there is told,
     not drawn behind the panel. */
  z-index: 13;
}
/* The scoreboard answers three questions at a glance: who is behind the
   champion, how the lane is going, and what they have built. The two teams
   stack so every row is one full-width table line with room for the build. */
.hud-score {
  position: absolute; top: 36px; left: 50%; transform: translateX(-50%);
  width: min(1020px, calc(96 * var(--vw, 1vw))); max-height: calc(86 * var(--vh, 1vh));
  overflow-y: auto;
  background:
    linear-gradient(180deg, rgba(34, 47, 22, 0.98) 0%, rgba(14, 20, 9, 0.985) 110px),
    rgba(11, 16, 7, 0.985);
  border: 2px solid #6e5a24; border-radius: 12px; padding: 0 0 16px;
  box-shadow:
    0 0 0 1px rgba(184, 155, 62, 0.5),
    inset 0 1px 0 rgba(232, 200, 98, 0.28),
    0 22px 60px rgba(0, 0, 0, 0.72);
  display: none; z-index: 9;
  scrollbar-width: thin; scrollbar-color: #6e5a24 #10160c;
}
.hud-score.open { display: block; }
.hud-score h3 {
  margin: 0 0 4px; padding: 12px 0 11px; font-size: 17px; font-weight: 800;
  letter-spacing: 3px; text-transform: uppercase; text-align: center; color: #f0dfae;
  background: linear-gradient(180deg, rgba(59, 78, 34, 0.55), rgba(20, 28, 12, 0));
  border-bottom: 2px solid #3a4f28; box-shadow: 0 1px 0 rgba(184, 155, 62, 0.35);
}
.hud-score-teams { display: flex; flex-direction: column; gap: 14px; padding: 10px 20px 0; }
.hud-score-team h4 {
  display: flex; align-items: center; gap: 10px;
  margin: 0 0 6px; font-size: 12px; letter-spacing: 2px; text-transform: uppercase;
}
.hud-score-team h4::after {
  content: ''; flex: 1; height: 1px; background: currentColor; opacity: 0.35;
}
.hud-score-team.blue h4 { color: #9dbcf5; }
.hud-score-team.red h4 { color: #f5a3a3; }
.hud-score-row {
  display: grid; grid-template-columns: 1.15fr 1fr 96px 54px 212px; gap: 10px;
  font-size: 13px; padding: 5px 8px; align-items: center; border-radius: 6px;
}
.hud-score-row + .hud-score-row { border-top: 1px solid rgba(58, 79, 40, 0.55); }
.hud-score-row.head {
  color: #93a87c; font-size: 10px; text-transform: uppercase; letter-spacing: 1.4px;
  border-top: 0; padding-bottom: 2px;
}
.hud-score-row.self {
  color: #f2ffd9; font-weight: 700;
  background: rgba(184, 155, 62, 0.12); box-shadow: inset 0 0 0 1px rgba(184, 155, 62, 0.4);
}
.hud-score-player { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hud-score-player .hud-human { color: #a7f9e3; font-weight: 800; font-size: 11px; margin-right: 4px; }
.hud-score-champ { color: #b6cc92; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hud-score-champ .lv { color: #93a87c; font-size: 11px; }
.hud-score-row.self .hud-score-champ { color: #e4f0cc; }
.hud-score-kda { color: #d8e6c0; white-space: nowrap; text-align: right; font-variant-numeric: tabular-nums; }
.hud-score-cs { color: #93a87c; text-align: right; font-variant-numeric: tabular-nums; }
.hud-score-row.self .hud-score-cs { color: #e8f5c8; }
.hud-score-build { display: flex; gap: 4px; justify-content: flex-end; }
.hud-score-build img {
  width: 30px; height: 30px; border-radius: 5px; border: 1px solid #4a5c34; display: block;
}
.hud-score-build .slot {
  width: 30px; height: 30px; border-radius: 5px; border: 1px dashed #2c3d1e; box-sizing: border-box;
}
/* The top of the screen, in order: team kills, then the target frame, then
   announcements. The score is the only one of the three that is always up,
   so it takes the very top and the other two moved down to clear it. */
.hud-teamscore {
  position: absolute; top: calc(8px + var(--safe-top, env(safe-area-inset-top, 0px)));
  left: 50%; transform: translateX(-50%);
  display: flex; align-items: center; gap: 12px;
  background: rgba(14, 20, 9, 0.85); border: 1px solid #3a4f28; border-radius: 6px;
  padding: 3px 14px; text-shadow: 0 1px 2px #000;
}
.hud-teamscore-n {
  font-size: 20px; font-weight: 800; min-width: 24px; text-align: center;
  font-variant-numeric: tabular-nums;
}
.hud-teamscore-n.mine { text-shadow: 0 0 10px rgba(184, 155, 62, 0.55), 0 1px 2px #000; }
.hud-teamscore-label {
  font-size: 9px; font-weight: 700; letter-spacing: 2px; color: #93a87c;
}
.hud-teamscore-clock {
  font-size: 13px; font-weight: 700; color: #d8e6c0; min-width: 42px; text-align: right;
  font-variant-numeric: tabular-nums; padding-left: 10px; border-left: 1px solid #3a4f28;
}
.hud-teamscore-wave {
  color: #ffdc8d; font-size: 12px; font-weight: 700; min-width: 84px;
  white-space: nowrap; font-variant-numeric: tabular-nums;
  border-left: 1px solid #9c8057; padding-left: 10px;
}
.hud-teamscore-wave:empty { display: none; }
.hud-teamscore-detail:not(:has(> :not(:empty))), .hud-teamscore-people:empty { display: none; }
.hud-teamscore-people {
  color: #a7f9e3; font-weight: 700; font-size: 12px; line-height: 15px;
  white-space: nowrap; padding: 0 6px; border-radius: 5px;
  max-width: 15em; overflow: hidden; text-overflow: ellipsis;
}
.hud-teamscore-people.joined {
  background: #98ffe1; color: #062a31; text-shadow: none; box-shadow: 0 0 10px #58ffdc88;
}
.hud.compact .hud-teamscore:has(.hud-teamscore-people:not(:empty)) { gap: 5px; padding-inline: 6px; }
.hud.compact .hud-teamscore-people { font-size: 11px; line-height: 13px; padding-inline: 3px; }
.hud-teamscore-detail:has(.hud-teamscore-people:not(:empty)) .hud-teamscore-wave { line-height: 12px; }
.hud.compact .hud-teamscore:has(.hud-teamscore-wave:not(:empty)) { gap: 5px; padding-inline: 6px; }
/* Make room for a single prompt. An outgoing card stops taking clicks immediately. */
.hud.lanes > :is(.hud-steps, .hud-lane-card, .hud-nudge):not(.on),
.hud.lanes.announce-cover > :is(.hud-steps, .hud-lane-card, .hud-nudge) {
  visibility: hidden; opacity: 0; pointer-events: none; transition: none;
}
.hud.lanes > :is(.hud-steps, .hud-lane-card, .hud-nudge) {
  top: calc(50px + var(--safe-top, env(safe-area-inset-top, 0px)));
}
.hud-target {
  position: absolute; top: 46px; left: 50%; transform: translateX(-50%);
  display: none; align-items: center; gap: 9px; min-width: 200px;
  background: rgba(14, 20, 9, 0.9); border: 1px solid #466030; border-radius: 8px;
  padding: 6px 10px;
}
.hud-target.open { display: flex; }
.hud-target img { width: 38px; height: 38px; border-radius: 6px; border: 1px solid #957c50; }
.hud-target-body { flex: 1; }
.hud-target-name { font-size: 12px; font-weight: 700; margin-bottom: 3px; }
.hud-target-bar { height: 13px; }
.hud-target-bar .hud-bar-text { line-height: 13px; white-space: nowrap; }
.hud-kda {
  position: absolute; top: calc(12px + var(--safe-top, env(safe-area-inset-top, 0px)));
  right: calc(12px + var(--safe-right, env(safe-area-inset-right, 0px))); text-align: right;
  background: rgba(14, 20, 9, 0.85); border: 1px solid #3a4f28; border-radius: 6px;
  padding: 5px 12px; font-size: 15px; font-weight: 800; color: #e8f5c8;
  text-shadow: 0 1px 2px #000; pointer-events: auto;
}
.hud-kda .cs { display: block; font-size: 11px; font-weight: 600; color: #93a87c; }
/* The player's points on the ladder of every human (ADR 0027): inside the
   K/D/A box and hung off its left edge, so the two share the corner
   whatever the K/D/A reads. The total banked, and under it a pop as points
   land. Only in a match that scores, from its first points. It takes no
   pointer, so the corner's tooltip stays the K/D/A's. */
.hud-points {
  position: absolute; top: -1px; right: calc(100% + 8px); display: none;
  padding: 5px 12px; border-radius: 6px; border: 1px solid #8a7430;
  background: rgba(30, 26, 12, 0.88); color: #ffe08a; white-space: nowrap;
  pointer-events: none; font-variant-numeric: tabular-nums;
}
.hud-points.on { display: block; }
.hud-points .label { display: block; font-size: 11px; font-weight: 600; color: #c9ad62; }
.hud-points-pop {
  position: absolute; top: calc(100% + 5px); right: 0; font-size: 14px; font-weight: 800;
  color: #ffd94a; text-shadow: 0 1px 3px #000, 0 0 10px rgba(255, 200, 80, 0.45);
  opacity: 0; white-space: nowrap;
}
.hud-points-pop.on { animation: hud-points-pop 1.6s ease-out forwards; }
/* A battle royale's note under it: where the points leave the goal's bar
   (ui/royale_goal_lines.ts). */
.hud-points-pop small { display: block; text-align: right; font-size: 11.5px; font-weight: 700;
  color: #f2e6c0; }
.hud.compact .hud-points-pop small { font-size: 10.5px; }
@keyframes hud-points-pop {
  0% { opacity: 0; transform: translateY(6px); }
  12% { opacity: 1; transform: translateY(0); }
  70% { opacity: 1; transform: translateY(0); }
  100% { opacity: 0; transform: translateY(-4px); }
}
.hud.compact .hud-points { padding: 4px 9px; }
/* A phone's minimap stands right under the corner (the thumb controls'
   layout), so there the pop comes out to the left of the box. */
.hud.compact .hud-points-pop { top: 11px; right: calc(100% + 6px); font-size: 12.5px; }
/* Informational wash: it must never swallow clicks meant for the shop,
   which stays usable while dead. Its own buttons opt back in. */
.hud-overlay {
  position: absolute; inset: 0; display: none; pointer-events: none;
  align-items: center; justify-content: center; flex-direction: column;
  background: rgba(0, 0, 0, 0.45); text-shadow: 0 2px 8px #000; z-index: 10;
}
.hud-overlay.open { display: flex; }
/* The pause menu and the end screen stand over everything in the HUD,
   the shop and the turn wall included: Back on a phone held upright opens
   the pause menu, and it used to open under the wall, out of reach. And
   they take every click, unlike the wash: the settings in the pause menu
   took none, and a click on one fell through to the match and walked the
   champion there (the maintainer, 2026-10-02, ticking the first steps). */
.hud-overlay.modal { z-index: 41; pointer-events: auto; }
.hud-overlay-title { font-size: 52px; font-weight: 800; letter-spacing: 2px; }
.hud-overlay-sub { font-size: 16px; margin-top: 6px; }
/* A Respawn death's life line, under the subtitle (ui/royale_life.ts). */
.hud-overlay-life { font-size: 14px; margin-top: 6px; color: #e6dcb8;
  font-variant-numeric: tabular-nums; }
/* Where the goal across matches stands, under the life line
   (ui/royale_goal_line.ts); its points, when they go under the level, kept
   in the middle. */
.hud-overlay-goal { font-size: 13.5px; margin-top: 6px; }
.hud-overlay-goal .goal-line-run { justify-content: center; }
/* Who carries the Burr of a Respawn death, under the life line
   (ui/royale_burr.ts): a thorn's red, the next life's target. */
.hud-overlay-burr { font-size: 15px; font-weight: 700; margin-top: 8px; color: ${BURR_COLOR};
  text-shadow: 0 1px 4px #000; }
.hud-overlay .return-duel { pointer-events: auto; cursor: pointer; touch-action: manipulation;
  min-height: 48px; max-width: min(90%, 340px); padding: 6px 16px; border-radius: 9px;
  border: 1px solid ${BURR_COLOR}; background: linear-gradient(115deg,#54192c,#261422);
  color: #fff3e1; font-family: inherit; box-shadow: 0 3px 14px #0009; }
.return-duel b { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.return-duel small { display: block; margin-top: 2px; color: #ffbccc; font-size: 0.88em; }
.return-duel:enabled:is(:hover,:focus-visible) { outline: 2px solid #ffdc92; }
.return-duel:disabled { cursor: default; }
.return-duel.chosen { background: #102c29; border-color: #8de5ce; }
.return-duel.chosen small { color: #9af9d9; }
/* The Respawn wait's globe (ui/royale_return.ts): it stands in the middle
   (render/planet_drop.ts RETURN_GLOBE_RIGHT), the wash's lines move into
   the column left of it, the shade thins toward it, and its line says what
   a tap or a click on it does. */
.hud-overlay.returning {
  padding-right: calc(50 * var(--vw, 1vw) + ${RETURN_GLOBE_HALF_VH + RETURN_WASH_GAP_VH} * var(--vh, 1vh));
  background: linear-gradient(90deg, rgba(0, 0, 0, 0.5), rgba(0, 0, 0, 0.3) 25%,
    rgba(0, 0, 0, 0.04) 40%); }
.hud-overlay.returning > * {
  max-width: calc(50 * var(--vw, 1vw) - ${RETURN_GLOBE_HALF_VH + RETURN_WASH_GAP_VH} * var(--vh, 1vh));
  text-align: center; text-wrap: balance; }
.hud-overlay-hint { font-size: 15px; font-weight: 700; margin-top: 8px; color: #ffe3a0; }
/* The thumb controls stand down meanwhile: their box under the right thumb
   took the tap meant for the globe, and a dead champion casts nothing. Their
   hint too, whose corner the column's lines reach on a phone; its fade clock
   stands still meanwhile (ui/hints_fade.ts hintsCovered). And a newcomer's
   Move ring (ui/thumb_stick_view.ts), drawn on the stage after the HUD, under
   the lines a long column runs on past its foot: a dead champion walks
   nowhere. */
.hud.thumbs.wait-globe .hud-slots, .hud.thumbs.wait-globe .hud-hints,
.hud.thumbs.wait-globe ~ .stick-ghost { visibility: hidden; }
.hud-menu-btn {
  pointer-events: auto; margin-top: 10px; padding: 10px 26px; border-radius: 6px;
  border: 1px solid #466030; background: #1d2a14; color: #d8e6c0;
  font-size: 14px; font-weight: 600; cursor: pointer;
}
.hud-menu-btn:hover { border-color: #7ca050; }
/* The end card holds the scoreboard table itself and stacks the two teams
   the same way the Tab panel does (its box: ui/end_screen.ts). */
.hud-end-card { display: flex; flex-direction: column; pointer-events: auto; }
/* The moment right after a match is the one moment a player is most likely
   to want the next one, so this is where the server is offered. Muted, so
   it never competes with Play again. */
.hud-end-join { pointer-events: auto; margin-top: 12px; font-size: 13px; color: #9fb089; }
/* A phone is 390 tall in the landscape the game puts it in: on a
   touchscreen a modal overlay starts at the top and scrolls, everything in
   it comes down a size, and the touch bar on the edge stands down while
   one is up, the way it does for the shop. The pause menu and the end
   screens lay their boxes over the screen (ui/pause_menu.ts,
   ui/end_screen.ts) and set their own rules over these. */
.hud.compact .hud-overlay.modal {
  justify-content: flex-start; overflow-y: auto; pointer-events: auto;
  padding: 8px 10px 14px; gap: 2px;
}
/* A scrolling column must not squeeze what it holds: without this the
   scoreboard, which is a flex child that may shrink, was crushed to its
   first heading while the overlay reported nothing to scroll. */
.hud.compact .hud-overlay.modal > * { flex: none; }
.hud.compact .hud-overlay-title { font-size: 26px; letter-spacing: 1px; }
.hud.compact .hud-overlay-sub { font-size: 12.5px; margin-top: 2px; }
.hud.compact .hud-overlay-life { font-size: 11.5px; margin-top: 3px; }
.hud.compact .hud-overlay-goal { font-size: 11px; margin-top: 3px; }
/* A phone: the Burr's line in two short lines, clear of the feed at the
   right, and the wash raised by their height, clear of the notices under
   it (ui/royale_layout.ts compactNotesBox). */
.hud.compact .hud-overlay-burr { font-size: 11.5px; margin-top: 4px; max-width: 250px;
  line-height: 1.2; text-wrap: balance; }
.hud.compact .hud-overlay:not(.returning):has(> .hud-overlay-burr:not([hidden])) { padding-bottom: 36px; }
.hud.compact .hud-overlay-hint { font-size: 12.5px; margin-top: 3px; }
/* Its foot over the notices, its top under the corner's chip; lines that
   outgrow the room run on past the foot rather than off the top (safe
   alignment, a browser without it keeps the foot; ui/royale_return.ts). */
.hud.compact .hud-overlay.returning { justify-content: flex-end; justify-content: safe flex-end;
  padding-top: ${RETURN_WASH_PHONE_TOP_PX}px; padding-bottom: ${RETURN_WASH_PHONE_BOTTOM_PX}px; }
.hud.compact .hud-overlay.returning .hud-overlay-title { font-size: 20px; }
/* With the thumb controls the touch bar stands at the left edge, Menu and
   Center beside the column's lines (ui/touch_bar.ts): the column starts
   past it, and its lines wrap in what is left before the globe
   (ui/royale_return.ts returnWashPhoneBox). */
.hud.compact.thumbs .hud-overlay.returning { padding-left: ${returnWashLeftCss()}; }
/* The wait's column is narrow on a phone: the goal's line breaks after its
   bar, two short lines kept in the column's middle. */
.hud.compact .hud-overlay.returning .goal-line-run { flex-wrap: wrap; justify-content: center;
  row-gap: 1px; }
.hud.compact .hud-overlay.returning .goal-line-run > span { flex-basis: 100%; text-align: center; }
.hud.compact .hud-end-rating { font-size: 13px; margin-top: 2px; min-height: 0; }
.hud.compact .hud-end-join { margin-top: 8px; font-size: 11.5px; }
.hud.compact .hud-menu-btn { margin-top: 6px; padding: 8px 18px; font-size: 13px; }
.hud.overlay-open ~ .touchbar { display: none; }

/* The feedback box (ui/feedback_box.ts), on the end screen and in the
   pause menu: the two moments a player is about to stop. It reads as a
   person asking, not as a form, so it is one line of words, one field and
   one button, and leaving it alone costs nothing. */
.hud-feedback {
  pointer-events: auto; margin-top: 14px; width: min(520px, calc(86 * var(--vw, 1vw)));
  border: 1px solid #4a5c34; border-radius: 10px; padding: 12px 14px;
  background: rgba(20, 30, 12, 0.72); text-align: left;
}
.hud-feedback-words b { display: block; font-size: 14px; color: #e8f0d4; }
.hud-feedback-words span { display: block; margin-top: 2px; font-size: 13px; color: #a8bd88; }
.hud-feedback-row { display: flex; gap: 8px; align-items: stretch; margin-top: 10px; }
/* An author rule for display beats the browser's own [hidden], so the row
   says it again: without this the field stayed on screen under the thank
   you once the line had been sent. */
.hud-feedback-row[hidden], .hud-feedback-words[hidden], .hud-feedback-thanks[hidden] {
  display: none;
}
.hud-feedback-field {
  flex: 1; min-width: 0; resize: none; border-radius: 7px;
  border: 1px solid #466030; background: #10160c; color: #e4f0cc;
  font: inherit; font-size: 13px; line-height: 1.4; padding: 8px 10px;
}
.hud-feedback-field:focus { outline: none; border-color: #7ca050; }
.hud-feedback-field::placeholder { color: #6f8456; }
.hud-feedback-row .hud-menu-btn { margin: 0; flex: none; align-self: stretch; }
.hud-feedback-thanks { font-size: 13px; color: #b6cc92; }
/* On a phone it is the last thing on a screen that is already full, so it
   takes as little of it as it can and still be typed into. */
.hud.compact .hud-feedback {
  margin-top: 8px; padding: 8px 10px; width: min(520px, calc(94 * var(--vw, 1vw)));
}
.hud.compact .hud-feedback-words b { font-size: 12.5px; }
.hud.compact .hud-feedback-words span { font-size: 11.5px; }
.hud.compact .hud-feedback-row { margin-top: 6px; gap: 6px; }
.hud.compact .hud-feedback-field { font-size: 12px; padding: 6px 8px; line-height: 1.35; }
.hud.compact .hud-feedback-row .hud-menu-btn { margin-top: 0; padding: 8px 14px; font-size: 12.5px; }
.hud.compact .hud-feedback-thanks { font-size: 12px; }
.hud-end-join a { color: #cbd9b4; }
/* The ladder box (ui/ladder_box.ts), on the end screen and in the pause
   menu of a match that scores: where the player stands on the ladder of
   every human, in gold. */
.hud-ladder {
  pointer-events: auto; margin: 12px 0 8px; width: min(520px, 90vw); box-sizing: border-box;
  padding: 10px 14px; border-radius: 10px; border: 1px solid #8a7430;
  background: rgba(30, 26, 12, 0.92); text-align: left; text-shadow: none; color: #e6dcb8;
}
.hud-ladder[hidden] { display: none; }
.hud-ladder-line { display: block; font-size: 15px; color: #ffe08a; }
.hud-ladder-earned { margin-left: 8px; color: #8fd06a; white-space: nowrap; }
.hud-ladder-level { display: block; margin-top: 3px; font-size: 13px; font-weight: 700;
  color: #f0d27a; }
.hud.compact .hud-ladder { margin-top: 8px; padding: 8px 10px; width: min(520px, 94vw); }
.hud.compact .hud-ladder-line { font-size: 13px; }
.hud.compact .hud-ladder-level { font-size: 12px; }
/* The battle royale (ADR 0031, ui/royale_hud.ts) has no gold, no shop,
   no recall, no lanes, no towers and no teams: what would say so stands
   down, and its own layer takes the top of the screen. */
.hud.royale .hud-teamscore, .hud.royale .hud-meta, .hud.royale .hud-lane-card,
.hud.royale .hud-kda .cs, .hud.royale .hud-feed, .hud.royale .hud-shop, .hud.royale .hud-score,
.hud.royale .hud-gold, .hud.royale .hud-slot.recall {
  display: none; }
/* The bag as loot: a gold word ahead of it, the empty places drawn as
   places to fill, and the pieces held edged in gold. */
.hud-inv-label { align-self: center; margin-right: 4px; font-size: 9.5px; font-weight: 800;
  letter-spacing: 1.4px; text-transform: uppercase; color: #c9a84a; text-shadow: 0 1px 2px #000; }
.hud.royale .hud-inv-slot { background: rgba(10, 12, 20, 0.55); border: 1px dashed #5a4c28; }
.hud.royale .hud-inv-slot.full { border: 1px solid #b8963f; background-color: #17140a;
  box-shadow: 0 0 6px rgba(232, 196, 108, 0.25); }
.hud.royale.br-dropping .hud-nudge, .hud.royale.br-dropping .hud-steps { visibility: hidden; }
/* On a desktop the first steps stand small at the top left, out of the
   middle where the first fight is read (the card covered it at 960x540);
   on a phone they keep their band and fold while a fight is on
   (ui/royale_steps.ts foldForFight). */
.hud.royale:not(.compact) .hud-steps, .hud.royale:not(.compact) .hud-steps.below {
  left: calc(${STEPS_LEFT_PX}px + var(--safe-left, env(safe-area-inset-left, 0px)));
  top: calc(${STEPS_TOP_PX}px + env(safe-area-inset-top, 0px)); transform: none;
  max-width: min(${STEPS_MAX_W_PX}px, calc(50% - ${STEPS_CLEAR_MIDDLE_PX}px));
  flex-direction: column; align-items: flex-start; gap: 6px; padding: 7px 10px 8px 12px; }
.hud.royale:not(.compact) .hud-steps-words span { font-size: 13px; }
/* On a phone, in the battle royale and the 5v5 alike, under the top line
   between the Menu column and the map, its label left out, so it ends above
   the champion's nameplate (ui/royale_layout.ts compactStepsBox). The lane
   card and the nudge stand under it while it shows, at its height
   (--steps-h, kept by the HUD; compactUnderStepsBox). */
.hud.compact { --band-right: ${COMPACT_STEPS_RIGHT_PX}px; }
.hud.compact.thumbs:has(> .hud-allies > div) { --band-right: ${COMPACT_STEPS_BY_ALLIES_PX}px; }
.hud.compact .hud-steps, .hud.compact .hud-steps.below {
  top: calc(${COMPACT_STEPS_TOP_PX}px + env(safe-area-inset-top, 0px));
  left: calc(${COMPACT_STEPS_LEFT_PX}px + var(--safe-left, env(safe-area-inset-left, 0px)));
  transform: none; width: max-content;
  max-width: calc(100% - ${COMPACT_STEPS_LEFT_PX}px - var(--band-right)
    - var(--safe-left, env(safe-area-inset-left, 0px))
    - env(safe-area-inset-right, 0px));
  padding: 4px 6px 4px 10px; gap: 8px; }
.hud.compact .hud-steps-words b { display: none; }
.hud.compact .hud-steps-words span { margin-top: 0; font-size: 12px; line-height: 1.3; }
.hud.compact .hud-steps-hide { padding: 4px 9px; }
.hud.compact:has(> .hud-steps.on) > .hud-lane-card,
.hud.compact:has(> .hud-steps.on) > .hud-nudge {
  top: calc(${COMPACT_STEPS_TOP_PX + COMPACT_UNDER_STEPS_GAP_PX}px
    + var(--steps-h, ${COMPACT_STEPS_H_PX[1]}px) + env(safe-area-inset-top, 0px)); }
/* The points' pop comes out to the left of the box, as on a phone: under
   it stands the battle royale's feed, and "+5 assist" fell under its
   first line, "+1 cache" on its fold. Both its lines keep to the box's
   side: the goal's note under it, longer than "+10 kill", drew the first
   line left with it, over the top line's "4 takedowns" at 667x375. */
.hud.royale .hud-points-pop { top: 11px; right: calc(100% + 6px); text-align: right; }
/* The battle royale's announcement stands over the wash of a death (SLAIN
   dimmed "Two Seedfalls have landed"), under the modal screens; on a
   desktop it keeps between the first steps' card and the feed, wrapping
   rather than running under the feed (ui/royale_layout.ts announceBox:
   at 960x540 "You took down Rushlantern" was cut to "Rushlanterr"). */
.hud.royale .hud-announce { top: ${ANNOUNCE_TOP_PX}px; z-index: ${ANNOUNCE_Z}; }
.hud.royale:not(.compact) .hud-announce { width: max-content; max-width: ${announceMaxWidthCss()};
  text-align: center; text-wrap: balance; line-height: 1.2; }
.hud.compact.royale .hud-announce { top: ${COMPACT_ANNOUNCE_TOP_PX}px; }
/* On a phone that is the first steps' band, in the 5v5 too (its line
   stands at 62 px): the card steps aside while a line shows, with no fade,
   and comes back once the line has faded (ui/royale_layout.ts
   compactAnnounceBox). */
.hud.compact.announce-cover .hud-steps { visibility: hidden; opacity: 0; transition: none; }
/* A phone's toast stands in the same band, over the champion's nameplate
   instead of across the champion (ui/royale_layout.ts compactToastBox),
   and the card steps aside while it shows. */
.hud.compact .hud-toast {
  top: calc(${COMPACT_STEPS_TOP_PX}px + env(safe-area-inset-top, 0px)); bottom: auto;
  left: calc(${COMPACT_STEPS_LEFT_PX}px + var(--safe-left, env(safe-area-inset-left, 0px)));
  transform: none; font-size: ${COMPACT_TOAST_FONT_PX}px; line-height: 1.3; padding: 5px 10px;
  max-width: calc(100% - ${COMPACT_STEPS_LEFT_PX}px - var(--band-right)
    - var(--safe-left, env(safe-area-inset-left, 0px))
    - env(safe-area-inset-right, 0px));
  text-wrap: balance; }
.hud.compact.toast-cover .hud-steps { visibility: hidden; opacity: 0; transition: none; }
/* On a short desktop window the 5v5's cards take the top band, as on a
   phone (ui/short_window.ts). */
${shortWindowCss('{ visibility: hidden; opacity: 0; transition: none; }')}
/* And the bottom block is drawn smaller there, its top under the
   champion's feet (ui/short_window.ts barScale). */
${shortBarCss()}/* While the Respawn wait's globe shows on a phone, over the globe and
   clear of the column of lines at its left, wrapping within that
   (ui/royale_return.ts returnAnnounceMaxPx). */
.hud.compact.royale.wait-globe .hud-announce { width: max-content;
  max-width: ${returnAnnounceMaxCss()}; text-align: center; text-wrap: balance; line-height: 1.2; }
/* Compact mode (touchscreens): the desktop sizes swallow a phone screen, so
   the whole bottom block scales down, the chat goes (there is no way to type
   in a match on a phone anyway; pings still flash on the map), and the hints
   shrink and fade out once read. */
.hud.compact .hud-bottom {
  bottom: calc(4px + env(safe-area-inset-bottom, 0px)); gap: ${COMPACT_ROW_GAP}px;
  transform: translateX(-50%) scale(${COMPACT_SCALE}); transform-origin: bottom center;
}
/* The tap to walk's slots, level-up marks and close buttons stay their
   size to look at and are tapped through areas a finger wide once the
   block is scaled: numbers in src/ui/compact_taps.ts, where a test keeps
   the areas clear of each other. */
${compactTapsCss()}
.hud.compact .hud-chat { display: none; }
.hud.compact .hud-announce { font-size: 20px; top: 62px; }
/* The 5v5's cards stand clear of the tower and the foe being fought, and a
   phone's lines clear of the target's frame (ui/card_place.ts). */
${cardPlaceCss()}.hud.compact .hud-spot { font-size: 32px; top: 96px; letter-spacing: 2px; }
.hud.compact .hud-spot.top { font-size: 44px; letter-spacing: 3px; }
/* A coach seat's bar (ui/coach_bar.ts) holds the top left on a phone and
   leaves on the stage where the feed reads clear of it. */
.hud.compact .hud-feed {
  font-size: 11px; left: calc(12px + var(--safe-left, env(safe-area-inset-left, 0px)));
  top: var(--coach-feed-top, 12px);
}
/* With the thumbs the touch bar (ui/touch_bar.ts) holds the left edge, and
   the feed ran down over its Menu and Shop buttons: it starts past the
   column, where the coach bar starts too. */
/* The controls hint stands under the feed's first line there, and the feed
   reads under the hint while it is up (ui/hints_fade.ts feedTopUnderHints),
   or under a coach seat's bar when that reaches lower. */
.hud.thumbs .hud-feed {
  left: calc(84px + var(--safe-left, env(safe-area-inset-left, 0px)));
  top: max(var(--coach-feed-top, 12px), var(--hints-feed-top, 12px));
}
.hud.compact .hud-hints {
  font-size: 9px; max-width: 170px; line-height: 1.45;
  left: calc(12px + env(safe-area-inset-left, 0px));
  bottom: calc(12px + env(safe-area-inset-bottom, 0px));
}
/* Faded once read, and read only while nothing covered it: the clock is
   ui/hints_fade.ts, not a delay here, since a delay counted the seconds
   the opening shop and the turn wall stood over it. */
/* On a phone the first steps' line crosses the hint's place: one at a time. */
.hud.compact:is(.cards-left, :has(.hud-steps.on)) .hud-hints { visibility: hidden; }
.hud-hints.faded { animation: hud-hints-fade 1s forwards; }
@keyframes hud-hints-fade { to { opacity: 0; visibility: hidden; } }
/* The thumb controls (CONTEXT.md: Thumb stick), the whole bottom of a
   phone's screen. The cluster: the attack button at the corner, Q W E R
   on one arc round it from the left to straight above (an ellipse, wider
   than tall, so the ultimate at the top stays in the lower half of the
   screen), the two sigils further left at the arc's foot; round,
   finger-sized, each placed by its key, nothing else in the corner. The
   level-up mark sits on the slot's shoulder rather than floating over
   it. The whole cluster scales with the phone's height (--thumb-scale,
   ui_scale.ts) from its bottom right corner; the minimap moves to the
   top for it. The bar with the bars and the items slides left of the
   middle so the two never meet on a narrow phone. The sizes and places
   are numbers in src/ui/thumb_cluster.ts, where a test keeps every
   circle clear of every other and a finger wide; only the look is
   written here. The corner is the safe area's (a phone's notch and
   rounded corners and the home bar; zero on a screen without them). */
.hud.thumbs .hud-slots {
  position: absolute; display: block;
  right: var(--safe-right, env(safe-area-inset-right, 0px));
  bottom: var(--safe-bottom, env(safe-area-inset-bottom, 0px));
  transform: scale(var(--thumb-scale, 1)); transform-origin: 100% 100%;
}
.hud.thumbs .hud-slot {
  position: absolute; border-radius: 50%;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.55); font-size: 15px;
  /* A slide on a slot is an aim; without this the browser takes the
     moving finger for a scroll and cancels the pointer under it. */
  touch-action: none;
}
.hud.thumbs .hud-slot.call {
  border: 2px solid #e8c862; box-shadow: 0 0 0 3px rgba(232, 200, 98, 0.6), 0 0 16px #e8c862;
}
.hud.thumbs .hud-slot-key { font-size: 9px; }
.hud.thumbs .hud-slot-up { font-size: 17px; line-height: 20px; border-radius: 50%; }
.hud.thumbs .hud-attack {
  position: absolute; border-radius: 50%;
  border: 2px solid #c9a84a; background: rgba(60, 40, 12, 0.85); color: #f0d890;
  display: flex; align-items: center; justify-content: center; letter-spacing: 1px;
  font-size: 14px; font-weight: 800; pointer-events: auto; touch-action: none;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.55);
}
.hud.thumbs .hud-attack:active { background: rgba(120, 80, 20, 0.95); }
${thumbClusterCss()}
.hud.thumbs .hud-bottom {
  left: 40%; bottom: calc(2px + env(safe-area-inset-bottom, 0px));
  transform: translateX(-50%) scale(0.62);
}
.hud.thumbs .hud-meta {
  max-width: 420px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  font-size: 17px; font-weight: 700; padding: 2px 10px; border-radius: 6px;
  color: #fff3d4; background: rgba(8, 17, 27, 0.82);
}
.hud.thumbs .hud-meta:empty { display: none; }
.hud.thumbs .hud-hints {
  max-width: 150px; left: calc(84px + var(--safe-left, env(safe-area-inset-left, 0px)));
  bottom: auto;
  top: 44px; font-size: 10px; padding: 4px 8px; border-radius: 6px;
  color: #e3e7e1; background: rgba(8, 17, 27, 0.82);
}
/* A phone held upright: the stick and the bar need the width. The match
   turns inside the page for it (the rotated view, game/rotated_view.ts);
   with that turned off, it waits behind the wall until the phone turns (a
   practice match holds its clock meanwhile, game/practice_clock.ts). An
   iPhone never turns the screen for the page, and with its rotation lock
   on it never turns at all: the wall says where the lock is, and has a
   way out. */
.hud-turn {
  display: none; position: absolute; inset: 0; z-index: 40; pointer-events: auto;
  flex-direction: column; gap: 12px;
  align-items: center; justify-content: center; text-align: center; padding: 24px;
  background: rgba(4, 8, 16, 0.92); font-size: 18px; font-weight: 700; letter-spacing: 0.3px;
}
.hud-turn-line {
  max-width: 300px; font-size: 14px; font-weight: 500; line-height: 1.45; color: #b8c7a0;
  letter-spacing: 0;
}
.hud-turn .hud-menu-btn { margin-top: 8px; min-height: 44px; }
/* Under the pause menu or the end screen the wall keeps its dark ground
   and lets go of its words, so the two never read through each other. */
.hud.overlay-open .hud-turn > * { visibility: hidden; }
/* The shop on a touchscreen: the same chest, sized for the screen it is
   on. It stood 700 px wide (its desktop minimum) on an 844 px phone, with
   a 95 by 28 close button, covering three quarters of the screen the
   moment a match opened: the first thing a visitor on a phone met, and
   the last thing several of them saw. It now fills the phone with a
   margin, its cards and its detail column shrink with it, and the close
   button is the one part that grows to a thumb. Narrower than 560 the
   detail column lies under the grid instead of beside it. */
.hud.compact .hud-shop {
  left: 6px; right: 6px; top: 6px; bottom: 6px;
  width: auto; min-width: 0; max-height: none; transform: none; border-radius: 10px;
}
.hud.compact .hud-shop-head { padding: 7px 10px; gap: 8px; }
.hud.compact .hud-shop-head h3 { font-size: 14px; letter-spacing: 1.5px; }
.hud.compact .hud-shop-head .hud-gold { font-size: 15px; }
/* The one line of prose in the head; the cards say the same thing. It
   was the head's spacer as well, so the close button takes over pushing
   itself to the corner where a thumb goes looking for it. */
.hud.compact .hud-shop-status { display: none; }
.hud.compact .hud-shop-close {
  margin-left: auto; font-size: 13px; padding: 10px 16px; min-height: 40px;
}
.hud.compact .hud-shop-grid { padding: 8px 10px 12px; }
.hud.compact .hud-shop-grid h4 { top: -8px; font-size: 11px; }
.hud.compact .hud-cards { grid-template-columns: repeat(auto-fill, minmax(104px, 1fr)); gap: 7px; }
.hud.compact .hud-card { padding: 7px 4px 6px; font-size: 11px; gap: 3px; }
.hud.compact .hud-card img { width: 40px; height: 40px; }
.hud.compact .hud-card-recipe { min-height: 0; }
.hud.compact .hud-card-recipe img { width: 14px; height: 14px; }
.hud.compact .hud-card-cost { font-size: 11.5px; }
.hud.compact .hud-shop-detail { width: 176px; padding: 10px; font-size: 11px; }
.hud.compact .hud-detail-name { font-size: 12px; letter-spacing: 0; }
.hud.compact .hud-detail-head { gap: 6px; margin-bottom: 8px; padding-bottom: 8px; }
.hud.compact .hud-detail-head img { width: 36px; height: 36px; }
/* A legendary's page is as tall as a phone: its Buy, which says the price,
   stays in reach. */
.hud.compact .hud-buy-foot {
  position: sticky; bottom: -10px; z-index: 1; margin: 0 -10px; padding: 4px 10px 8px;
  background: #0a1524;
}
.hud.compact .hud-detail-stats { line-height: 1.35; margin-bottom: 8px; }
.hud.compact .hud-detail-tier { letter-spacing: 0.2px; }
.hud.compact .hud-detail-cost { display: none; }
.hud.compact .hud-detail-passive { margin-bottom: 8px; padding: 4px 8px; line-height: 1.3; }
.hud.compact .hud-build-icon, .hud.compact .hud-build-icon img { width: 34px; height: 34px; }
/* The touch bar (ui/touch_bar.ts) rides the screen edge above the HUD's
   own layer, so it floated over the first column of items. It stands
   down while the shop is up; its Shop button is what opened it, and the
   shop's own Close is what ends it. */
.hud.shop-open ~ .touchbar { display: none; }
/* Narrow is the match stage's width, not the page's: a phone held upright
   and turned (game/match_stage.ts) is as wide as the phone is tall, and
   there the stage answers container queries. */
@media (max-width: 560px) {
  .match-stage:not(.turned) .hud.compact .hud-shop-body { flex-direction: column; }
  .match-stage:not(.turned) .hud.compact .hud-shop-detail {
    width: auto; max-height: 40%; border-left: none; border-top: 2px solid #3a4f28;
  }
}
@container (max-width: 560px) {
  .hud.compact .hud-shop-body { flex-direction: column; }
  .hud.compact .hud-shop-detail {
    width: auto; max-height: 40%; border-left: none; border-top: 2px solid #3a4f28;
  }
}
/* Only where the browser would not turn the screen itself
   (game/orientation.ts) and the player turned the rotated view off
   (game/rotated_view.ts): with the lock granted there is nothing to ask,
   and a turned stage is landscape already. */
@media (orientation: portrait) {
  .match-stage:not(.turned) .hud.compact.turn-needed .hud-turn { display: flex; }
  /* The touch bar rides above the HUD's layer; behind the wall its
     buttons would float over it with nothing to act on. The wall's own
     button is the way out, Back the way to the pause menu. */
  .match-stage:not(.turned) .hud.compact.turn-needed ~ .touchbar { display: none; }
}
`;

export interface NetHooks {
  sendChat?: (text: string) => void;
  sendPing?: (x: number, z: number) => void;
  // A first step done, or 'off' for the guide hidden, for the seat report
  // (ui/first_steps.ts, server/seat_report.ts).
  sendStep?: (id: string) => void;
}

export class Hud {
  private readonly duel = new DuelView();
  private readonly snowLine = new SnowLine();
  private foeAttack?: (id: number) => void;
  private readonly world: IWorld;
  private readonly selfId: number;
  private selfTeam: TeamId;
  private readonly metaText: HTMLElement;
  private readonly teamScore: TeamScore;
  private readonly allies: Allies | null;
  private readonly statusRow: HTMLElement;
  private readonly auraWatch = new AuraWatch();
  private readonly health: HudHealthBar;
  private readonly manaFill: HTMLElement;
  private readonly manaText: HTMLElement;
  private readonly xpFill: HTMLElement;
  private readonly xpText: HTMLElement;
  private readonly slots = new Map<
    AbilityKey,
    {
      root: HTMLElement;
      cd: HTMLElement;
      pips: HTMLElement;
      up: HTMLElement;
      // The count of a spell cast from charges (charge_face.ts).
      charges: HTMLElement;
    }
  >();
  private readonly sigilSlots: { root: HTMLElement; cd: HTMLElement }[] = [];
  private readonly invSlots: HTMLElement[] = [];
  private readonly levelBadge: HTMLElement;
  private readonly goldText: HTMLElement;
  private readonly manaBar: HTMLElement;
  private readonly shop: HTMLElement;
  private readonly shopStatus: HTMLElement;
  private readonly shopGoldText: HTMLElement;
  private readonly shopDetail: HTMLElement;
  private readonly itemButtons = new Map<string, HTMLButtonElement>();
  private readonly ownBadges = new Map<string, HTMLElement>();
  private shopSelected: string | null = null;
  private lastDetailSig = '';
  private lastLevel = -1;
  // Every champion's run of kills, counted in sim seconds off the deaths
  // this client already receives (src/ui/multikill.ts).
  private readonly multikill = new MultikillLadder();
  private lastWardenUp: boolean | null = null;
  // Latest Boon expiries seen per side: a grant is "until moved forward",
  // which is how the claim announcement knows WHOSE it was.
  private lastBoonMineUntil = 0;
  private lastBoonEnemyUntil = 0;
  // The rings as last seen: whether each creature stood, and the aspect
  // it carried, so a rise and a claim are announced on the edge.
  private readonly lastRingUp = new Map<string, boolean>();
  private readonly lastRingAspect = new Map<string, AspectId>();
  private readonly lastRingAscendant = new Map<string, boolean>();
  // Latest Wrath expiries seen per side, read like the Boon's.
  private lastWrathMineUntil = 0;
  private lastWrathEnemyUntil = 0;
  // Stacks held per side at the last frame: a claim is "mine grew".
  private lastFavorSum: [number, number] = [0, 0];
  private deathRecap = '';
  private readonly deathOverlay: HTMLElement;
  private readonly deathTitle: HTMLElement;
  private readonly deathSub: HTMLElement;
  private readonly endOverlay: HTMLElement;
  // The end screen's Play again, for "Play it now" (src/ui/skin_reward.ts).
  private playAgain: () => void = () => {};
  private readonly endHead: HTMLElement;
  private readonly endTitle: HTMLElement;
  private readonly endSub: HTMLElement;
  private readonly endRating: HTMLElement;
  private readonly endStats: HTMLElement;
  private readonly escapeOverlay: HTMLElement;
  private readonly feed: HTMLElement;
  private social?: ReturnType<typeof mountCommunity>;
  private readonly chatLog: HTMLElement;
  private readonly chatInput: HTMLInputElement;
  private readonly announceEl: HTMLElement;
  private readonly spotEl: HTMLElement;
  private readonly toastEl: HTMLElement;
  private toastTimer = 0;
  private readonly score: HTMLElement;
  private readonly scoreTeams: [HTMLElement, HTMLElement];
  private readonly kdaText: HTMLElement;
  private readonly kdaCs: HTMLElement;
  // The points on the ladder beside it (ADR 0027), and whether this match
  // has banked any: only one that scores shows the box and the ladder box.
  private readonly pointsBox: HTMLElement;
  private readonly pointsTotal: HTMLElement;
  private readonly pointsPop: HTMLElement;
  private readonly pointsLabel: HTMLElement;
  private pointsSeen = false;
  // What this match has banked so far, for the ladder boxes.
  private pointsEarned = 0;
  private readonly endLadder: LadderBox;
  private readonly pauseLadder: LadderBox;
  private readonly targetFrame: HTMLElement;
  private readonly targetPortrait: HTMLImageElement;
  private readonly targetName: HTMLElement;
  private readonly targetHealth: HudHealthBar;
  private targetId: number | null = null;
  private unitEye: UnitEye | null = null;
  private cardPlace: CardPlace = 'top';
  private cardPlacedAt = Number.NEGATIVE_INFINITY;
  private targetKey = '';
  private netHooks: NetHooks = {};
  // Touch two-step casting: a finger tap on an ability or sigil slot arms
  // the cast through these callbacks (wired by boot to game/touch.ts).
  private castTaps: { ability(key: AbilityKey): void; sigil(slot: number): void } | null = null;
  // The thumb controls' slots (game/touch.ts): pointer events forwarded raw.
  private castTouch: CastTouch | null = null;
  // A mouse's click on a spell's slot (wired by boot): what it does to a
  // spell not learned yet (ui/slot_tap.ts).
  private slotClick: ((key: AbilityKey) => void) | null = null;
  // The line on screen, a line that holds its slot (announce's `keep`), and
  // what waits for it (ui/announce_line.ts).
  private readonly announceLine = new AnnounceLine();
  private spotUntil = 0;
  // Until when the first steps' card stays aside for the call (spotting).
  private spotCoverUntil = 0;
  private sawBattleBegin = false;
  private sawFirstBlood = false;
  // The opening buy is the easiest thing in the genre to forget, so the
  // shop is already open when the match starts. Once, and only at the top.
  private openedOpeningShop = false;
  // On a phone the match opens on the map and the Shop button glows
  // (ui/opening_shop.ts shopCallOn): called, and opened since.
  private shopCalled = false;
  private shopCallOpened = false;
  // That opening shop is still up: from the moment it opens by itself to
  // the first time it closes. A practice match holds its clock meanwhile
  // (game/practice_clock.ts); the shop opened again later does not.
  private openingShopUp = false;
  // The bottom block (spell bar, items, the + of a waiting skill point).
  private bottomEl: HTMLElement | null = null;
  // The controls hint and its fade clock (ui/hints_fade.ts): seconds of
  // uncovered screen, null hold on a mouse where it stays.
  private readonly hintsEl: HTMLElement;
  private hintsClock: HintsClock;
  private readonly hintsHold: number | null;
  // The feed's place under the thumbs hint last written (feedTopUnderHints),
  // so a frame writes the style only when it moves.
  private feedUnderHints: number | null = null;
  // What the browser answered the landscape ask (setLandscapeLocked), and
  // whether the phone is upright: with the setting for the rotated view
  // (game/rotated_view.ts), what decides whether the turn wall stands.
  private landscapeLock: LockAnswer = 'asking';
  private readonly portrait: MediaQueryList | null;
  private readonly onSettings: () => void;
  // When a touch last pressed the game's canvas, in seconds: the first
  // steps' hide button does not hear a tap in the middle of walking by
  // taps (ui/steps_hide.ts).
  private lastGroundTap: number | null = null;
  private readonly onGroundTap = (e: PointerEvent): void => {
    if (e.pointerType === 'touch' && e.target instanceof HTMLCanvasElement) {
      this.lastGroundTap = performance.now() / 1000;
    }
  };
  private endPlayed = false;
  // No account behind this match: a Guest's (ADR 0024) or a visitor's
  // practice.
  private readonly guest: boolean;
  private readonly matchScores: boolean;
  // The two feedback boxes (ui/feedback_box.ts) and whether this match has
  // already had its line: one is asked for, not one per place it is asked.
  private readonly endFeedback: FeedbackBox;
  private readonly pauseFeedback: FeedbackBox;
  // The pause menu's line over a Respawn fall (ui/pause_menu.ts).
  private readonly pauseWait: HTMLElement;
  private readonly updateInvite?: (open: boolean) => void;
  private feedbackSent = false;
  // The line at the start of a match that points at the box.
  private readonly nudgeEl: HTMLElement;
  private nudge: NudgeState = NUDGE_START;
  // Which mode this match runs in, for the line's context. The HUD is
  // handed it because only the host knows (game/boot.ts).
  private readonly mode: 'practice' | 'online';
  // The lane guidance (ui/lane_guide.ts; ADR 0026): who is in front of
  // the screen, the seat's lane and whether the player got there, and the
  // card that tells it, in the nudge's slot and ahead of it.
  private readonly guideMode: GuideMode;
  // The Range: the HUD calls no wave, lane or creature in it.
  private readonly range: boolean;
  private guide: LaneGuide | null = null;
  private laneCard: LaneCardState = LANE_CARD_START;
  // The lane card's close button was pressed: no card after a fall.
  private laneCardClosed = false;
  private readonly laneCardEl: HTMLElement;
  private readonly laneTitleEl: HTMLElement;
  private readonly laneLineEl: HTMLElement;
  // The card's walk: one ordinary move order, handed in by the host so it
  // goes the way a right-click's does (game/boot.ts).
  private laneWalk: ((p: Vec2) => void) | null = null;
  // The first steps (ui/first_steps.ts): where the newcomer stands, the
  // card that says the step, and how the player plays, for its words.
  private steps: StepsState;
  private readonly stepsEl: HTMLElement;
  private readonly stepsLineEl: HTMLElement;
  private readonly stepsInput: StepsInput;
  // The shop picked the suggested item itself (ui/shop_suggestion.ts): it
  // follows the suggestion as it moves, until the player picks their own.
  private shopPickedSuggestion = false;
  // The recall's key on the bar (a mouse only; a phone's touch bar has its
  // own), and what pressing it does, handed in by the host (game/boot.ts).
  private recallSlot: HTMLElement | null = null;
  private recallPress: (() => void) | null = null;
  private lastTowerCount: number | null = null;
  private readonly rootEl: HTMLElement;
  // A touchscreen: the compact layout, and the one that may need the
  // phone turned (game/orientation.ts).
  private readonly coarsePointer: boolean;
  private readonly stopScale: () => void;
  private stopShort: () => void;
  private readonly stopThumbScale: () => void;
  private readonly styleEl: HTMLStyleElement;
  // A match on the Wanderseed (ADR 0031): no gold, shop, recall or lanes.
  private readonly planet: boolean;
  // The battle royale's layer (ui/royale_hud.ts) and its first steps
  // (ui/royale_steps.ts); null in a 5v5 and in a Thornfray's games, whose
  // own layer (ui/fray_hud.ts) takes its place.
  private readonly royale: RoyaleHud | null;
  private readonly fray: FrayHud | null;
  private readonly spellCall = new SpellCall();
  private royaleSteps: RoyaleStepsState | null = null;
  // The Range's own first steps (ui/range_steps.ts); null in a match.
  private rangeSteps: RangeStepsState | null = null;
  // Respawn's wash (ui/royale_life.ts): the life that just ended, under
  // the subtitle, and the champions last seen, for the killer's recap.
  private readonly royaleVariant: RoyaleVariant | null;
  private readonly royaleLife = new RoyaleLife();
  // The own falls: the wait's globe stays down over the first.
  private readonly seatFalls = new SeatFalls();
  private readonly royaleSeen = new SeenChampions();
  private readonly deathLife: HTMLElement;
  // Respawn's wash: where the goal across matches stands
  // (ui/royale_goal_lines.ts); null outside the battle royale, shown in
  // Respawn alone.
  private readonly deathGoal: GoalLineView | null;
  // Who carries the Burr of a Respawn death (ui/royale_burr.ts).
  private readonly deathBurr: HTMLElement;
  private readonly returnButton: HTMLButtonElement;
  private readonly returnName: HTMLElement;
  private readonly returnReward: HTMLElement;
  private returnTarget: number | null = null;
  // The Respawn wait's globe line (ui/royale_return.ts returnHint).
  private readonly deathHint: HTMLElement;
  // The best Respawn tally the line kept before this match's card, read
  // once (ui/royale_result.ts cardBest).
  private royaleBestBefore: number | null = null;
  // The points on this browser's line of the ladder before this match and
  // since, anchored to the total each points message carries, for the end
  // card's goal (ui/royale_goal.ts); null in a 5v5, which writes the total
  // as it comes (showPoints).
  private readonly royaleGoal: GoalTrack | null;

  constructor(
    container: HTMLElement,
    world: IWorld,
    selfId: number,
    selfTeam: TeamId,
    // Where the end screen and the escape menu exits go: main.ts decides
    // what 'menu' and 'again' mean for the mode this match ran in.
    onExit: (action: PostMatchAction) => void,
    guest = false,
    mode: 'practice' | 'online' = 'practice',
    // Who is in front of the screen, for the lane guidance: a person on
    // the seat, a coach whose bot plays it, or a replay viewer.
    guide: GuideMode = 'play',
    // The battle royale's rule set when this match is one (ADR 0031).
    royale: RoyaleVariant | null = null,
    // The Range (CONTEXT.md): no waves, no lanes, no creatures to call.
    range = false,
    // The end screen's first button: Play again, or Back to the lobby when
    // the match's private lobby lives on (ADR 0036). Either is 'again'.
    again: 'play' | 'lobby' = 'play',
    // The match banks points on the ladder (match_start.scores, ADR 0027).
    scores = false,
    previousScore: number | null = null,
    // A Thornfray's game (docs/design/thornfray.md): the round it opens on.
    fray: FrayStart | null = null,
  ) {
    this.range = range;
    this.planet = royale !== null;
    this.matchScores = scores;
    this.world = world;
    this.selfId = selfId;
    this.selfTeam = selfTeam;
    this.guest = guest;
    this.mode = mode;
    this.guideMode = guide;
    this.royaleVariant = royale;
    this.royaleGoal = royale
      ? new GoalTrack(
          () => getSettings().royaleGoal,
          (total) => updateSettings({ royaleGoal: total }),
        )
      : null;

    const style = document.createElement('style');
    style.textContent = CSS + COMBAT_HUD_CSS + DUEL_CSS + FRAY_BADGE_CSS;
    document.head.appendChild(style);
    this.styleEl = style;

    const root = document.createElement('div');
    // Compact mode on touchscreens: a phone needs the middle of the screen
    // for the game, so the fixed desktop sizes shrink (see the .compact CSS).
    const coarsePointer =
      typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
    // The thumb controls (CONTEXT.md: Thumb stick): the casting slots leave
    // the bottom bar for a cluster under the right thumb, with the attack
    // button at the corner, and a press on a slot aims by sliding.
    const thumbs = coarsePointer && getSettings().touchScheme === 'thumbs';
    // turn-needed until the browser answers (setLandscapeLocked): a phone
    // that refuses gets the rotated view instead, and keeps the line
    // asking for a turn only when the player turned that off.
    this.coarsePointer = coarsePointer;
    this.portrait =
      typeof window.matchMedia === 'function' ? window.matchMedia('(orientation: portrait)') : null;
    this.hintsHold = hintsHold(coarsePointer, thumbs);
    this.hintsClock = hintsStart(guide);
    // The first steps, for a person on the seat: what this browser has
    // done, unless the player hid the guide. A coach or a replay viewer
    // meets none, and that is not remembered as hidden.
    const settingsNow = getSettings();
    // The battle royale has its own list (ui/royale_steps.ts), under the
    // same Hide guide; the 5v5's stands finished there.
    const guideOff = settingsNow.stepsOff || guide !== 'play';
    // So has the Range (ui/range_steps.ts), which leaves the lane's steps
    // for the first match.
    this.steps = stepsStart(guideOff || royale !== null || range, settingsNow.stepsDone);
    if (royale && !fray) {
      this.royaleSteps = royaleStepsStart(guideOff, settingsNow.royaleStepsDone);
    }
    if (range) this.rangeSteps = rangeStepsStart(guideOff, settingsNow.stepsDone);
    // No shop opens itself, no minions spawn: a battle royale starts on
    // the drop (ADR 0031).
    if (royale) {
      this.openedOpeningShop = true;
      this.sawBattleBegin = true;
    }
    // Skip the first-wave call in the Range and on a late join.
    if (range || firstWaveIn(this.world.time) === 0) this.sawBattleBegin = true;
    this.stepsInput = !coarsePointer ? 'mouse' : thumbs ? 'thumbs' : 'tap';
    root.className = coarsePointer ? `hud compact${thumbs ? ' thumbs' : ''} turn-needed` : 'hud';
    if (fray) root.classList.add('fray');
    if (royale) root.classList.add('royale');
    else if (!range) root.classList.add('lanes');
    if (!coarsePointer) root.classList.add('keyboard');
    this.rootEl = root;
    // The interface size (src/game/ui_scale.ts): the screen's, or the
    // player's choice, followed live while the match is on. The screen is
    // the match stage's (game/match_stage.ts), whose height on a phone
    // held upright and turned is the phone's width.
    const stageHeight = (): number => stageSizeOf(container).height;
    this.stopScale = followUiScale(root, () => getSettings().uiScale, stageHeight);
    // A short desktop window stacks the 5v5's cards in the top band.
    this.stopShort = coarsePointer
      ? (): void => undefined
      : followShortWindow(root, () => getSettings().uiScale, stageHeight);
    // The thumb controls' size, from the height of the phone (ui_scale.ts).
    this.stopThumbScale = thumbs ? followThumbScale(root, stageHeight) : (): void => undefined;
    // The setting for the rotated view changes from the pause menu: the
    // wall follows it at once, as the stage does.
    this.onSettings = (): void => this.syncTurnNeeded();
    window.addEventListener(SETTINGS_EVENT, this.onSettings);
    window.addEventListener('pointerdown', this.onGroundTap, true);
    const el = <K extends keyof HTMLElementTagNameMap>(
      tag: K,
      cls: string,
      text?: string,
    ): HTMLElementTagNameMap[K] => {
      const e = document.createElement(tag);
      e.className = cls;
      if (text !== undefined) e.textContent = text;
      return e;
    };

    const bottom = el('div', 'hud-bottom');
    bottom.append(this.duel.label);
    this.bottomEl = bottom;
    // On a short desktop window it is drawn smaller (ui/short_window.ts).
    if (!coarsePointer) {
      const stopBar = followShortBar(root, bottom, () => getSettings().uiScale, stageHeight);
      const stopCards = this.stopShort;
      this.stopShort = (): void => {
        stopCards();
        stopBar();
      };
    }
    this.statusRow = el('div', 'hud-statuses');
    this.metaText = el('div', 'hud-meta');
    this.teamScore = new TeamScore(
      TEAM_TEXT_COLORS,
      selfTeam,
      mode === 'online' && guide === 'play' && !royale && !range ? selfId : undefined,
    );
    this.allies =
      !royale && !range && guide !== 'watch' ? new Allies(selfTeam, selfId, TEAM_TINT[0]) : null;
    if (this.allies) root.appendChild(this.allies.el);

    const bars = el('div', 'hud-bars');
    const mkBar = (color: string): { bar: HTMLElement; fill: HTMLElement; text: HTMLElement } => {
      const bar = el('div', 'hud-bar');
      const fill = el('div', 'hud-bar-fill');
      fill.style.background = color;
      const text = el('div', 'hud-bar-text');
      bar.append(fill, text);
      bars.appendChild(bar);
      return { bar, fill, text };
    };
    const hp = el('div', 'hud-bar');
    bars.appendChild(hp);
    this.health = new HudHealthBar(hp, '#3f9b45');
    const mana = mkBar('#3763b8');
    const xp = mkBar('#8a5fc9');
    xp.bar.classList.add('xp');
    this.manaBar = mana.bar;
    this.manaFill = mana.fill;
    this.manaText = mana.text;
    this.xpFill = xp.fill;
    this.xpText = xp.text;

    // Level and gold get first-class visual weight: a gold-rimmed level
    // badge and a coin counter flanking the bars, not a line of small text.
    this.levelBadge = el('div', 'hud-level', '1');
    attachTooltip(this.levelBadge, () => {
      const me = this.world.units.get(this.selfId);
      if (!me) return [];
      return me.level >= MAX_LEVEL
        ? [`Level ${me.level}`, 'Maximum level reached.']
        : [`Level ${me.level}`, `XP ${Math.floor(me.xp)} / ${xpForNext(me.level)} to next level.`];
    });
    const canOpenShop = !royale && !coarsePointer && seatShops(guide);
    const goldBox = el(canOpenShop ? 'button' : 'div', 'hud-gold');
    if (canOpenShop) {
      goldBox.title = 'Open shop (P)';
      goldBox.addEventListener('click', () => {
        goldBox.blur();
        this.toggleShop();
      });
    }
    this.goldText = el('span', '', '0g');
    goldBox.append(el('span', 'hud-coin'), this.goldText);
    attachTooltip(goldBox, () => [
      'Gold',
      'Earned from minions, kills, towers, and over time.',
      `Spend it in the ${keyed('shop', 'P', coarsePointer)} at your fountain.`,
    ]);
    const mainRow = el('div', 'hud-main');
    // No gold in a battle royale: loot is the build (ADR 0031).
    if (royale) mainRow.append(this.levelBadge, bars);
    else mainRow.append(this.levelBadge, bars, goldBox);

    const self = world.units.get(selfId);
    const def = self?.championId ? world.championDef(self.championId) : null;

    const tintSlot = (slot: HTMLElement, key: string): void => {
      const tint = KEY_TINTS[key];
      if (!tint) return;
      slot.style.backgroundImage = `url(${iconDataUrl('', tint[0], tint[1])})`;
      slot.style.backgroundSize = 'cover';
      slot.style.textShadow = '0 2px 4px #000';
    };

    // A coach seat's spells are a kit to read (game/seat_casts.ts): a
    // press arms and aims nothing, the + never shows, and a held slot
    // reads its tooltip under the thumb too.
    const casts = seatCasts(guide);
    const slots = el('div', casts ? 'hud-slots' : 'hud-slots kit');
    // The passive, visible in-game at last: a small round emblem ahead of
    // Q whose tooltip carries the passive's name and what it does. The
    // thumb cluster has no room for a button that casts nothing.
    // Not in a battle royale: a gold disc marked P ahead of Q read as the
    // shop's button there, where there is no shop (ADR 0031).
    if (def && !thumbs && !royale) {
      const passive = el('div', 'hud-slot passive');
      passive.style.backgroundImage = `url(${passiveIconUrl(def.id)})`;
      passive.style.backgroundSize = 'cover';
      passive.appendChild(el('span', 'hud-slot-key', 'P'));
      passive.appendChild(this.duel.meter);
      // Authored text (a forged passive's name and flavor) rides these
      // lines as HTML: escaped like every other authored string.
      attachTooltip(passive, () => [
        `${escapeAuthored(def.passive.name)} (passive)`,
        escapeAuthored(def.passive.description),
      ]);
      slots.appendChild(passive);
    }
    for (const key of KEYS) {
      const slot = el('div', 'hud-slot');
      if (def) {
        // A painted icon derived from the ability record itself; the hotkey
        // moves to a corner badge so the art stays readable.
        slot.style.backgroundImage = `url(${abilityIconUrl(key, def.abilities[key], def.id)})`;
        slot.style.backgroundSize = 'cover';
        slot.appendChild(el('span', 'hud-slot-key', key));
      } else {
        slot.textContent = key;
        tintSlot(slot, key);
      }
      const cd = el('div', 'hud-slot-cd');
      cd.style.display = 'none';
      slot.appendChild(cd);
      const pips = el('div', 'hud-slot-pips');
      slot.appendChild(pips);
      const charges = el('div', 'hud-slot-charges');
      charges.style.display = 'none';
      slot.appendChild(charges);
      const up = el('div', 'hud-slot-up', '+');
      up.style.display = 'none';
      up.addEventListener('click', (e) => {
        e.stopPropagation();
        this.world.levelAbility(this.selfId, key);
      });
      slot.appendChild(up);
      slot.dataset.key = key;
      // Names live in the tooltip only; labels under the bar collided with
      // the inventory row below. Under the thumb a held slot is an aim,
      // not a read: no tooltip there.
      if (def && (!thumbs || !casts)) {
        attachTooltip(slot, () => describeAbility(key, def.abilities[key]));
      }
      // Touch has no keyboard: a QUICK tap on the slot arms the two-step
      // cast (game/touch.ts). A press held past LONG_PRESS_MS is a read,
      // the tooltip shows while the finger rests (tooltips.ts), and must
      // not arm on release. A mouse casts by the keys and reads the slot by
      // hovering it; its click goes to setSlotClick, where only a spell not
      // learned yet answers it. With the thumb controls every pointer event
      // goes raw to the cast touch, captured so a slide off the slot still
      // ends on it.
      let downAt = 0;
      let clickDown = false;
      slot.addEventListener('pointerdown', (e) => {
        if (!casts) return;
        if (e.pointerType !== 'touch') {
          clickDown = e.button === 0 && e.target !== up;
          return;
        }
        if (e.target === up) return;
        e.preventDefault();
        downAt = performance.now();
        if (thumbs) {
          slot.setPointerCapture(e.pointerId);
          const p = pointOnStage(slot, e.clientX, e.clientY);
          this.castTouch?.abilityDown(key, p.x, p.y);
        }
      });
      slot.addEventListener('pointermove', (e) => {
        if (casts && thumbs && e.pointerType === 'touch') {
          const p = pointOnStage(slot, e.clientX, e.clientY);
          this.castTouch?.abilityMove(key, p.x, p.y);
        }
      });
      slot.addEventListener('pointerup', (e) => {
        if (!casts) return;
        if (e.pointerType !== 'touch') {
          if (clickDown && e.button === 0 && e.target !== up) this.slotClick?.(key);
          clickDown = false;
          return;
        }
        if (e.target === up) return;
        if (thumbs) {
          const p = pointOnStage(slot, e.clientX, e.clientY);
          this.castTouch?.abilityUp(key, p.x, p.y);
          return;
        }
        if (performance.now() - downAt >= LONG_PRESS_MS) return;
        this.castTaps?.ability(key);
      });
      slot.addEventListener('pointercancel', (e) => {
        if (casts && thumbs && e.pointerType === 'touch') this.castTouch?.abilityCancel(key);
      });
      slots.appendChild(slot);
      this.slots.set(key, { root: slot, cd, pips, up, charges });
    }
    for (const [i, keyLabel] of (['D', 'F'] as const).entries()) {
      const slot = el('div', 'hud-slot');
      slot.style.borderColor = '#6b5a2e';
      const sigilId = self?.sigils[i];
      const sigilDef = sigilId ? SIGILS[sigilId] : undefined;
      if (sigilDef) {
        slot.style.backgroundImage = `url(${sigilIconUrl(sigilDef)})`;
        slot.style.backgroundSize = 'cover';
        slot.appendChild(el('span', 'hud-slot-key', keyLabel));
      } else {
        slot.textContent = keyLabel;
        tintSlot(slot, keyLabel);
      }
      const cd = el('div', 'hud-slot-cd');
      cd.style.display = 'none';
      slot.appendChild(cd);
      slot.dataset.key = keyLabel;
      if (!thumbs || !casts) {
        attachTooltip(slot, () => {
          const u = this.world.units.get(this.selfId);
          const sigil = u?.sigils[i] ? SIGILS[u.sigils[i]!] : undefined;
          return sigil ? describeSigil(sigil) : [];
        });
      }
      let sigilDownAt = 0;
      slot.addEventListener('pointerdown', (e) => {
        if (!casts || e.pointerType !== 'touch') return;
        e.preventDefault();
        sigilDownAt = performance.now();
        if (thumbs) {
          slot.setPointerCapture(e.pointerId);
          const p = pointOnStage(slot, e.clientX, e.clientY);
          this.castTouch?.sigilDown(i, p.x, p.y);
        }
      });
      slot.addEventListener('pointermove', (e) => {
        if (casts && thumbs && e.pointerType === 'touch') {
          const p = pointOnStage(slot, e.clientX, e.clientY);
          this.castTouch?.sigilMove(i, p.x, p.y);
        }
      });
      slot.addEventListener('pointerup', (e) => {
        if (!casts || e.pointerType !== 'touch') return;
        if (thumbs) {
          const p = pointOnStage(slot, e.clientX, e.clientY);
          this.castTouch?.sigilUp(i, p.x, p.y);
          return;
        }
        if (performance.now() - sigilDownAt >= LONG_PRESS_MS) return;
        this.castTaps?.sigil(i);
      });
      slot.addEventListener('pointercancel', (e) => {
        if (casts && thumbs && e.pointerType === 'touch') this.castTouch?.sigilCancel(i);
      });
      slots.appendChild(slot);
      this.sigilSlots.push({ root: slot, cd });
    }

    // The recall, a key on the bar beside the spells: B was a key nobody
    // knew (the maintainer, 2026-10-02). A phone has its own Recall on the
    // touch bar, and the thumb cluster no room for one more button.
    // No recall in a battle royale (ADR 0031).
    if (!coarsePointer && !royale) {
      const recall = el('div', 'hud-slot recall');
      recall.append(recallMark(), el('span', 'hud-slot-key', 'B'));
      attachTooltip(recall, () => [
        'Recall (B)',
        'Stand still a few seconds: you go home, heal, and can shop.',
      ]);
      recall.addEventListener('click', () => this.recallPress?.());
      slots.appendChild(recall);
      this.recallSlot = recall;
    }

    const inv = el('div', 'hud-inv');
    // In a battle royale the bag is the loot the champion holds, named as
    // such, so its empty places never read as a shop's (ADR 0031).
    if (royale) inv.appendChild(el('span', 'hud-inv-label', LOOT_LABEL));
    for (let i = 0; i < 6; i++) {
      const slot = el('div', 'hud-inv-slot');
      attachTooltip(slot, () => {
        const u = this.world.units.get(this.selfId);
        const itemId = u?.items[i];
        const itemDef = itemId ? ITEMS[itemId] : undefined;
        if (!itemDef) return royale ? [...LOOT_EMPTY] : [];
        const lines = describeItem(itemDef, statLabel(itemDef.stats));
        // Nothing to sell it for in a battle royale: no gold, no fountain.
        if (royale) return lines;
        if (itemDef.drink) lines.push(`Click or press ${i + 1} to drink it.`);
        return [...lines, 'Right-click to sell (70 percent back, at fountain).'];
      });
      // A click on a Sapdraught drinks it, anywhere.
      slot.addEventListener('click', () => this.drinkSlot(i));
      // Right-click sells at the fountain for 70 percent of the price.
      slot.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        if (this.planet || !seatShops(this.guideMode)) return;
        const u = this.world.units.get(this.selfId);
        const itemId = u?.items[i];
        if (!u || itemId === undefined) return;
        if (!this.canShop()) {
          playSfx('deny');
          this.toast('You can only sell at your fountain.');
          return;
        }
        const def = ITEMS[itemId];
        if (this.world.sellItem(this.selfId, i)) {
          playSfx('buy');
          if (def) this.toast(`Sold ${def.name} for ${Math.floor(def.cost * 0.7)}g.`);
          this.update();
        }
      });
      inv.appendChild(slot);
      this.invSlots.push(slot);
    }

    if (thumbs) {
      // The cluster: the slots around the attack button, under the right
      // thumb, placed by the .hud.thumbs rules; the bar keeps the rest.
      const attack = el('div', 'hud-attack', 'ATK');
      attack.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'touch') e.preventDefault();
      });
      attack.addEventListener('pointerup', (e) => {
        if (e.pointerType === 'touch') this.castTouch?.attack();
      });
      slots.appendChild(attack);
      root.appendChild(slots);
      bottom.append(this.statusRow, this.metaText, mainRow, inv);
    } else if (!coarsePointer) {
      const deck = el('div', 'hud-deck');
      if (def) {
        const portrait = el('img', 'hud-face');
        portrait.alt = def.name;
        setPortrait(portrait, def.id, TEAM_TINT[0]);
        deck.appendChild(portrait);
      }
      deck.append(mainRow, slots, inv);
      bottom.append(this.statusRow, this.metaText, deck);
    } else {
      bottom.append(this.statusRow, this.metaText, mainRow, slots, inv);
    }

    const hints = el('div', 'hud-hints');
    this.hintsEl = hints;
    hints.textContent = royale
      ? royaleHints(this.stepsInput, getSettings().leftClickMoves)
      : coarsePointer
        ? getSettings().touchScheme === 'thumbs'
          ? 'Left thumb: the stick walks. Right thumb: tap a spell to cast it, slide it to ' +
            'aim. ATK attacks. Tap the + to level up.'
          : 'Tap: move / attack. Tap a spell, then tap the ground to cast it (tap the spell ' +
            'again to cancel). Drag pans the camera, pinch zooms, Center snaps back to your ' +
            'champion. Level up: tap the +.'
        : stepsFinished(this.steps)
          ? `${getSettings().leftClickMoves ? 'Click' : 'Right-click'}: move / attack. ` +
            'Arrows: walk. A: attack-move. S: stop and hold. B: recall. ' +
            'Q W E R: hold to aim, release to cast (right-click cancels). D F: sigils. P: shop. ' +
            'Tab: scoreboard. Enter: chat. G: ping. Esc: menu. Screen edges pan the camera; ' +
            'Space recenters; left-click the minimap to look. Level up: Alt+key or click +.'
          : // While the first steps lead a newcomer, the keys they need and no
            // more: the steps say the rest when it comes up.
            `${getSettings().leftClickMoves ? 'Click' : 'Right-click'}: move / attack. ` +
            'Arrows: walk. Q W E R: spells. B: recall. P: shop. Esc: menu.';

    // The always-visible personal score: K / D / A plus creep
    // score, top right.
    const kda = el('div', 'hud-kda');
    this.kdaText = el('div', '', '0 / 0 / 0');
    this.kdaCs = el('span', 'cs', 'CS 0');
    // The points on the ladder (ADR 0027), hung off the box's left edge
    // and shown from the first points of a match that scores.
    this.pointsBox = el('div', 'hud-points');
    this.pointsTotal = el('div', '', '0');
    this.pointsPop = el('div', 'hud-points-pop');
    this.pointsLabel = el('span', 'label', 'points');
    this.pointsBox.append(this.pointsTotal, this.pointsLabel, this.pointsPop);
    kda.append(this.kdaText, this.kdaCs, this.pointsBox);
    attachTooltip(kda, () => ['Kills / Deaths / Assists', 'CS: minions last-hit.']);

    // The attacked target's frame: portrait, name, and health at
    // the top of the screen while an attack order stands.
    this.targetFrame = el('div', 'hud-target');
    this.targetPortrait = document.createElement('img');
    this.targetPortrait.alt = '';
    const targetBody = el('div', 'hud-target-body');
    this.targetName = el('div', 'hud-target-name');
    const targetBar = el('div', 'hud-bar hud-target-bar');
    this.targetHealth = new HudHealthBar(targetBar, 'var(--target-fill)');
    targetBody.append(this.targetName, targetBar);
    this.targetFrame.append(this.targetPortrait, targetBody);

    // The shop: a large centered window (clear of the minimap) laid out like
    // the genre expects. Components and drinks on top (ui/shop_sections.ts),
    // finished items below with their recipes visible on the card, and a
    // detail pane showing the full build
    // path, the discounted price, and a Buy button.
    this.shop = el('div', 'hud-shop');
    const shopHead = el('div', 'hud-shop-head');
    shopHead.appendChild(el('h3', '', 'Shop'));
    const shopGoldBox = el('div', 'hud-gold');
    this.shopGoldText = el('span', '', '0g');
    shopGoldBox.append(el('span', 'hud-coin'), this.shopGoldText);
    this.shopStatus = el('div', 'hud-shop-status');
    const shopClose = el(
      'button',
      'hud-shop-close',
      keyed('Close', 'P', coarsePointer),
    ) as HTMLButtonElement;
    shopClose.type = 'button';
    shopClose.addEventListener('click', () => this.toggleShop());
    shopHead.append(shopGoldBox, this.shopStatus, shopClose);

    const shopBody = el('div', 'hud-shop-body');
    const shopGrid = el('div', 'hud-shop-grid');
    const makeCard = (item: (typeof ITEM_LIST)[number]): HTMLButtonElement => {
      // The tier class paints the card frame: stone, silver, gold.
      const btn = el('button', `hud-card tier${item.tier}`) as HTMLButtonElement;
      btn.type = 'button';
      const own = el('span', 'hud-card-own');
      own.style.display = 'none';
      const icon = document.createElement('img');
      icon.src = itemIconUrl(item);
      icon.width = 64;
      icon.height = 64;
      const recipe = el('div', 'hud-card-recipe');
      for (const compId of item.buildsFrom ?? []) {
        const comp = ITEMS[compId];
        if (!comp) continue;
        const mini = document.createElement('img');
        mini.src = itemIconUrl(comp);
        recipe.appendChild(mini);
      }
      btn.append(
        own,
        icon,
        el('div', 'hud-card-name', item.name),
        recipe,
        el('div', 'hud-card-cost', `${item.cost}g`),
      );
      attachTooltip(btn, () => describeItem(item, statLabel(item.stats)));
      btn.addEventListener('click', () => this.selectShopItem(item.id));
      btn.addEventListener('dblclick', () => this.tryBuy(item.id));
      this.itemButtons.set(item.id, btn);
      this.ownBadges.set(item.id, own);
      return btn;
    };
    const addSection = (title: string, items: readonly (typeof ITEM_LIST)[number][]): void => {
      shopGrid.appendChild(el('h4', '', title));
      const cards = el('div', 'hud-cards');
      for (const item of items) cards.appendChild(makeCard(item));
      shopGrid.appendChild(cards);
    };
    for (const section of shopSections()) addSection(section.title, section.items);
    this.shopDetail = el('div', 'hud-shop-detail');
    shopBody.append(shopGrid, this.shopDetail);
    this.shop.append(shopHead, shopBody);

    this.feed = el('div', 'hud-feed');

    const chat = el('div', 'hud-chat');
    this.chatLog = el('div', '');
    this.chatInput = el('input', 'hud-chat-input') as HTMLInputElement;
    this.chatInput.maxLength = 200;
    this.chatInput.placeholder = royale
      ? 'Chat · /all for everyone'
      : 'Team chat · /all for everyone';
    this.chatInput.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        const text = this.chatInput.value.trim();
        if (text.length > 0) {
          if (this.netHooks.sendChat) this.netHooks.sendChat(text);
          else this.pushChat('You', this.selfTeam, text);
        }
        this.chatInput.value = '';
        this.closeChat();
      } else if (e.key === 'Escape') {
        this.chatInput.value = '';
        this.closeChat();
      }
    });
    chat.append(this.chatLog, this.chatInput);
    if (mode === 'online' && guide === 'play') {
      this.social = mountCommunity(root, {
        guest,
        match: true,
        royale: !!royale,
        greet: () => this.netHooks.sendChat?.('/all 👋 Hello!'),
        ended: () => this.endScreenUp(),
        join: (code) => {
          if (!this.endScreenUp()) return;
          const store = tabStore();
          rememberLobby(store, code);
          if (readLobby(store) === code) window.location.reload();
          else window.location.assign(`/?join=${encodeURIComponent(code)}`);
        },
      });
      const quick = el('details', 'co-quick');
      const toggle = el('summary', '', 'Chat');
      quick.append(toggle);
      for (const word of QUICK_CHAT) {
        const b = el('button', '', word);
        b.onclick = () => {
          quick.open = false;
          this.netHooks.sendChat?.(`/all ${word}`);
        };
        quick.append(b);
      }
      const people = el('button', '', 'Players');
      people.onclick = () => {
        quick.open = false;
        this.social?.open();
      };
      quick.append(people);
      for (const kind of ['pointerdown', 'mousedown', 'touchstart', 'click'])
        quick.addEventListener(kind, (e) => e.stopPropagation());
      root.append(quick);
    }

    this.announceEl = el('div', 'hud-announce');
    this.spotEl = el('div', 'hud-spot');
    this.toastEl = el('div', 'hud-toast');

    this.nudgeEl = el('div', 'hud-nudge');
    const nudgeWords = el('div', 'hud-nudge-words');
    nudgeWords.append(el('b', '', FEEDBACK_ASK), el('span', '', nudgeCall(coarsePointer)));
    const nudgeClose = el('button', 'hud-nudge-close', '\u00d7');
    nudgeClose.setAttribute('aria-label', 'Close');
    nudgeClose.addEventListener('click', (e) => {
      e.stopPropagation();
      this.endNudge();
    });
    this.nudgeEl.append(nudgeWords, nudgeClose);
    this.nudgeEl.addEventListener('click', () => {
      this.endNudge();
      if (!this.escapeOverlay.classList.contains('open')) this.toggleEscapeMenu();
      this.pauseFeedback.reveal(!coarsePointer);
    });

    // In 5v5 this shares one slot with the lane and feedback cards.
    // The settings panel can bring a hidden guide back.
    this.stepsEl = el('div', 'hud-steps');
    const stepsWords = el('div', 'hud-steps-words');
    this.stepsLineEl = el('span', '');
    stepsWords.append(el('b', '', STEPS_TITLE), this.stepsLineEl);
    const stepsHide = el('button', 'hud-steps-hide', STEPS_HIDE);
    stepsHide.type = 'button';
    // On a touchscreen the first tap asks and a second one hides
    // (ui/steps_hide.ts); the label comes back when the ask lapses.
    let hideArmed: HideArm = null;
    let hideLapse: ReturnType<typeof setTimeout> | undefined;
    stepsHide.addEventListener('click', (e) => {
      e.stopPropagation();
      const now = performance.now() / 1000;
      const press = pressHide(hideArmed, now, coarsePointer, this.lastGroundTap);
      if (!press.heard) return;
      hideArmed = press.armed;
      clearTimeout(hideLapse);
      if (press.hide) {
        stepsHide.textContent = STEPS_HIDE;
        this.hideFirstSteps();
        return;
      }
      stepsHide.textContent = STEPS_HIDE_SURE;
      hideLapse = setTimeout(() => {
        hideArmed = null;
        stepsHide.textContent = STEPS_HIDE;
      }, HIDE_ARM_S * 1000);
    });
    this.stepsEl.append(stepsWords, stepsHide);
    // On a phone the lane card and the nudge stand under the card
    // at its height, one line or two (the stylesheet's --steps-h).
    if (typeof ResizeObserver === 'function') {
      new ResizeObserver(() => {
        this.rootEl.style.setProperty('--steps-h', `${this.stepsEl.offsetHeight}px`);
      }).observe(this.stepsEl);
    }

    // The lane card: the seat's lane, and a tap that walks the champion
    // there while it has not arrived; the close button only closes.
    this.laneCardEl = el('div', 'hud-lane-card');
    const laneWords = el('div', 'hud-lane-words');
    this.laneTitleEl = el('b', '');
    this.laneLineEl = el('span', '');
    laneWords.append(this.laneTitleEl, this.laneLineEl);
    const laneClose = el('button', 'hud-lane-close', '\u00d7');
    laneClose.setAttribute('aria-label', 'Close');
    laneClose.addEventListener('click', (e) => {
      e.stopPropagation();
      this.laneCardClosed = true;
      this.endLaneCard();
    });
    this.laneCardEl.append(laneWords, laneClose);
    this.laneCardEl.addEventListener('click', () => {
      const target = this.guide?.target;
      if (this.laneCardWalks() && target) {
        if (this.laneWalk) this.laneWalk(target);
        else this.world.orderMove(this.selfId, target.x, target.z);
      }
      this.endLaneCard();
    });

    this.score = el('div', 'hud-score');
    this.score.append(el('h3', '', 'Scoreboard (Tab)'));
    const teamsWrap = el('div', 'hud-score-teams');
    const mkTeam = (cls: string, label: string): HTMLElement => {
      const box = el('div', `hud-score-team ${cls}`);
      box.appendChild(el('h4', '', label));
      const rows = el('div', '');
      box.appendChild(rows);
      teamsWrap.appendChild(box);
      return rows;
    };
    this.scoreTeams = [
      mkTeam(teamClass(0, selfTeam), 'Team 1'),
      mkTeam(teamClass(1, selfTeam), 'Team 2'),
    ];
    this.score.appendChild(teamsWrap);

    this.deathOverlay = el('div', 'hud-overlay');
    this.deathSub = el('div', 'hud-overlay-sub');
    this.deathTitle = el('div', 'hud-overlay-title', 'SLAIN');
    this.deathLife = el('div', 'hud-overlay-life');
    this.deathLife.hidden = true;
    this.deathGoal = royale ? goalLineView('hud-overlay-goal') : null;
    if (this.deathGoal) this.deathGoal.root.hidden = true;
    this.deathHint = el('div', 'hud-overlay-hint');
    this.deathHint.hidden = true;
    this.deathBurr = el('div', 'hud-overlay-burr');
    this.deathBurr.hidden = true;
    this.returnButton = el('button', 'hud-overlay-burr return-duel');
    this.returnButton.type = 'button';
    this.returnButton.hidden = true;
    this.returnName = el('b', '');
    this.returnReward = el('small', '');
    this.returnButton.append(this.returnName, this.returnReward);
    this.returnButton.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.returnButton.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.returnTarget === null || this.nudgeBlocked() || this.isChatOpen()) return;
      this.royale?.chooseReturn(this.royaleLife.firstFall(), this.returnTarget);
    });
    // In reading order: who, this life, the goal, the Burr, then the
    // globe's line.
    this.deathOverlay.append(this.deathTitle, this.deathSub, this.duel.recap, this.deathLife);
    if (this.deathGoal) this.deathOverlay.append(this.deathGoal.root);
    this.deathOverlay.append(this.deathBurr, this.returnButton, this.deathHint);

    this.endOverlay = el('div', 'hud-overlay modal');
    this.endTitle = el('div', 'end-title');
    this.endSub = el('div', 'hud-end-sub');
    this.endRating = el('div', 'hud-end-rating');
    this.endStats = el('div', 'hud-end-card');
    const endAgain = el(
      'button',
      'hud-menu-btn primary',
      again === 'lobby' ? 'Back to the lobby' : 'Play again',
    );
    this.playAgain = () => endAgain.click();
    endAgain.addEventListener('click', () => {
      // The rematch may reuse the last pick and skip the lock-in click, so
      // this click is the gesture that takes the next match fullscreen.
      // The lobby's own Start match asks for it when the next one begins.
      if (again === 'play') {
        if (this.guideMode === 'play') trackAgain({ mode: this.mode });
        requestGameFullscreen();
      }
      onExit('again');
    });
    const endReturn = el('button', 'hud-menu-btn', 'Return to menu');
    endReturn.addEventListener('click', () => onExit('menu'));
    const endBtns = el('div', 'end-btns');
    endBtns.append(endAgain, endReturn);
    if (!guest && mode === 'online' && guide === 'play' && !royale && scores && again === 'play') {
      const party = el('button', 'hud-menu-btn', 'Create lobby');
      party.title = 'Play together again in a private lobby';
      party.style.gridColumn = '1 / -1';
      party.onclick = () => onExit('party');
      endBtns.append(party);
    }
    // The result: VICTORY or DEFEAT, the match time, the rating, the ways on.
    this.endHead = el('div', 'hud-end-head');
    const endLines = el('div', 'end-lines');
    endLines.append(this.endSub, this.endRating);
    this.endHead.append(this.endTitle, endLines, endBtns);
    const endJoin = el('div', 'hud-end-join');
    const joinLink = document.createElement('a');
    joinLink.href = DISCORD;
    joinLink.target = '_blank';
    joinLink.rel = 'noreferrer';
    joinLink.textContent = 'the Discord';
    endJoin.append('Looking for a team, or something to report? Join ', joinLink, '.');
    // The box that asks what to improve (ui/feedback_box.ts). Here first,
    // since the end screen is where a match is over and there is nothing
    // left to interrupt.
    this.endFeedback = this.buildFeedback('end');
    // Where the player stands on the ladder of every human (ui/ladder_box.ts,
    // ADR 0027): right under the result, since it is the result that
    // stays. A Guest's name is changed on the landing's own panel.
    this.endLadder = buildLadderBox(el);
    this.pauseLadder = buildLadderBox(el);
    // Its boxes laid over the screen (ui/end_screen.ts): the result over
    // the ladder, the scoreboard, the feedback box over the Discord line.
    fillEndScreen(this.endOverlay, 'teams', {
      head: this.endHead,
      lead: [],
      table: this.endStats,
      side: [this.endFeedback.root],
      foot: endJoin,
      ladder: this.endLadder.root,
    });

    this.escapeOverlay = el('div', 'hud-overlay modal');
    // And in the pause menu, which is the other door out: whoever is
    // about to press Leave match is the one with something to say.
    this.pauseFeedback = this.buildFeedback('pause');
    this.pauseWait = el('div', '');
    this.pauseWait.hidden = true;
    // Its boxes laid over the screen (ui/pause_menu.ts).
    const pauseArt = def ? el('img', '') : undefined;
    if (def && pauseArt) setPortrait(pauseArt, def.id, TEAM_TINT[0]);
    this.updateInvite = fillPauseMenu(this.escapeOverlay, {
      online: mode === 'online',
      inviteView: guide === 'play' && royale === 'respawn' ? () => world.royaleView?.() : undefined,
      duelOffers: () => this.royale?.duelOffers,
      portrait: pauseArt,
      settings: buildSettingsPanel(),
      ladder: this.pauseLadder.root,
      feedback: this.pauseFeedback.root,
      wait: this.pauseWait,
      touch: coarsePointer,
      onResume: () => this.toggleEscapeMenu(),
      onFullscreen: () => toggleGameFullscreen(),
      onLeave: () => onExit('menu'),
    });

    // The turn wall: the ask, where an iPhone keeps its rotation lock, and
    // the pause menu's own way out, for a phone that will not turn.
    const turnWall = el('div', 'hud-turn');
    const turnLeave = el('button', 'hud-menu-btn', 'Leave match');
    turnLeave.addEventListener('click', () => onExit('menu'));
    // The loading card before the match asked already (ui/turn_ask.ts).
    turnWall.append(
      el('div', '', `${TURN_ASK} to play`),
      el('div', 'hud-turn-line', TURN_LOCK_LINE),
      turnLeave,
    );

    root.append(turnWall, bottom);
    // Only a person on the seat meets the controls hint (hintsStart).
    if (!this.hintsClock.faded) root.appendChild(hints);
    root.append(
      kda,
      this.teamScore.el,
      this.targetFrame,
      this.shop,
      this.feed,
      chat,
      this.announceEl,
      this.laneCardEl,
      this.nudgeEl,
      this.stepsEl,
      this.spotEl,
      this.toastEl,
      this.score,
      this.deathOverlay,
      this.endOverlay,
      this.escapeOverlay,
    );
    container.appendChild(root);
    const royaleHost = royale
      ? {
          root,
          world,
          selfId,
          selfTeam,
          variant: royale,
          touch: coarsePointer,
          playing: guide === 'play',
          attackFoe: (id: number) => this.foeAttack?.(id),
          walkTo: (at: Vec2) => this.laneWalk?.(at),
          openInvite: () => {
            if (!this.escapeOverlay.classList.contains('open')) this.toggleEscapeMenu();
            this.escapeOverlay.querySelector<HTMLButtonElement>('.hud-pause-btn.invite')?.focus();
          },
          learnedCombo: settingsNow.royaleStepsDone.includes(OPENING_LEARNED),
          previousScore,
          onExit,
        }
      : null;
    this.fray = fray ? new FrayHud({ root, world, selfId, onExit }, fray) : null;
    this.royale = royaleHost && !fray ? new RoyaleHud(royaleHost) : null;
    this.royale?.setAnnounce((text, color, holdMs, keep) =>
      this.announce(text, color, holdMs, keep),
    );
  }

  // The next round of a Thornfray's game, or the same one after a lost
  // connection: its layer starts over, the bar and the rest stay.
  setFray(start: FrayStart): void {
    this.fray?.setStart(start);
  }

  // The viewer's champion changed sides (The Hunt).
  setViewerTeam(team: TeamId): void {
    this.selfTeam = team;
    this.targetKey = '';
  }

  // The renderer drew a picture (game/boot.ts frame).
  drawn(): void {
    this.fray?.drawn();
  }

  setNetHooks(hooks: NetHooks): void {
    this.netHooks = hooks;
  }

  // The server's verdict on this player's rating, shown on the end screen
  // (it arrives right after the winning snapshot). The Forge queue names
  // its own ladder so the number is never mistaken for the classic one.
  setMatchResult(
    rated: boolean,
    delta: number,
    rating: number,
    queue?: 'forge',
    way?: 'bot',
  ): void {
    if (!rated) {
      this.endRating.textContent =
        'Not rated: rating needs a public queue match with humans on both sides.';
      this.endRating.style.color = '#93a87c';
      this.endRating.style.fontSize = '12px';
      return;
    }
    const label = way === 'bot' ? 'bot rating' : queue === 'forge' ? 'Forge rating' : 'rating';
    this.endRating.textContent = `${delta >= 0 ? '+' : ''}${delta} ${label} (now ${rating})`;
    this.endRating.style.color = delta >= 0 ? '#8fd06a' : '#d06a6a';
  }

  // Only the part the HUD missed. A reload starts at zero while a socket
  // redial keeps its HUD. Neither should announce an old award.
  restorePoints({ earned, total }: ResumedPoints): void {
    if (
      !Number.isSafeInteger(earned) ||
      earned <= this.pointsEarned ||
      !Number.isSafeInteger(total) ||
      total < earned
    )
      return;
    this.countPoints(earned - this.pointsEarned, total);
  }

  // The total is the line's, both modes: the goal's level anchors to it,
  // and a 5v5 keeps it for the landing and the next battle royale's card
  // (game/settings.ts royaleGoal).
  private countPoints(delta: number, total: number): void {
    this.pointsSeen = true;
    this.pointsEarned += delta;
    if (this.royaleGoal) this.royaleGoal.earn(delta, total);
    else if (Number.isFinite(total)) updateSettings({ royaleGoal: total });
    this.endLadder.setEarned(this.pointsEarned);
    this.pauseLadder.setEarned(this.pointsEarned);
    this.pointsBox.classList.add('on');
    this.pointsTotal.textContent = total.toLocaleString('en-US');
    this.pointsLabel.textContent = pointsWord(total);
  }

  // Points banked on this player's line of the ladder (ADR 0027): the
  // total beside the K/D/A and a pop with the reason. A Guest's first
  // points say plainly, once per browser, that the match is on a ladder.
  showPoints(delta: number, total: number, reason: PointsReason, soloCrest?: SoloCrestAward): void {
    this.countPoints(delta, total);
    // A Thornfray's screen says nothing of them (docs/design/thornfray.md).
    if (this.fray) return;
    if (soloCrest && reason === 'kill') this.royale?.earnCrest(soloCrest);
    this.pointsPop.textContent = popText(delta, reason);
    // In a battle royale, under it, where the points leave the goal's bar:
    // the count's total, the line's once a message has carried it, as the
    // wash and the end card read it.
    if (this.royaleGoal) {
      const note = document.createElement('small');
      note.textContent = goalPopNoteOn(this.royaleGoal, delta);
      this.pointsPop.appendChild(note);
    }
    this.pointsPop.classList.remove('on');
    // Reading the layout flushes the removal, so the pop plays again.
    void this.pointsPop.offsetWidth;
    this.pointsPop.classList.add('on');
    if (this.guest && !getSettings().ladderTold) {
      updateSettings({ ladderTold: true });
      this.announce(firstPointsText(delta), '#ffd94a', 4200, true);
    }
  }

  // The battle royale's events off a world tick (net/royale_client.ts): the
  // loot that lands, and what the first steps count.
  onRoyaleNotes(notes: readonly RoyaleNote[]): void {
    if (notes.length > 0) this.royale?.onNotes(notes);
  }

  // The battle royale's end screen, when the server says this person is
  // out for good or the match is over (RoyaleResult). The ladder box and
  // the feedback box move under it from the 5v5's end
  // screen, which a battle royale never opens.
  showRoyaleResult(result: RoyaleResult, together?: HTMLButtonElement): void {
    if (!this.royale) return;
    if (this.escapeOverlay.classList.contains('open')) this.toggleEscapeMenu();
    const extras: HTMLElement[] = [];
    if (this.scores()) {
      this.endLadder.refresh();
      extras.push(this.endLadder.root);
    }
    const own = this.world.scoreboard().find((r) => r.unitId === this.selfId);
    if (own && this.guideMode === 'play')
      extras.unshift(matchHonors([], own, result.place === 1, result.v, this.mode === 'online'));
    extras.push(this.endFeedback.root);
    // Respawn's best (ui/royale_result.ts cardBest): the one the line kept
    // before this match goes on the card, as the server sends it, else the
    // browser's cache (game/settings.ts royaleBest), which keeps the higher
    // of it and this seat's tally after it for a server that sent none.
    // Read once, so a card drawn again says the same.
    const respawn = result.v === 'respawn';
    if (this.royaleBestBefore === null) {
      this.royaleBestBefore = cardBest(result, getSettings().royaleBest);
    }
    const best = this.royaleBestBefore;
    this.royale.showResult(
      result,
      extras,
      {
        assists: own?.assists ?? 0,
        best: respawn ? best : 0,
        goal: this.scores() ? (this.royaleGoal?.model() ?? null) : null,
      },
      together,
    );
    if (respawn) {
      const kept = Math.max(best, respawnTally(result));
      if (kept !== getSettings().royaleBest) updateSettings({ royaleBest: kept });
    }
    this.deathOverlay.classList.remove('open');
    // Heard once, when it came: Respawn's middle of the field hears
    // nothing (ui/royale_result.ts royaleSting).
    if (!this.endPlayed) {
      this.endPlayed = true;
      const sting = royaleSting(result);
      if (sting) {
        playSfx(sting);
        announceVoice(sting, true);
      }
    }
    this.syncOverlay();
  }

  // A Thornfray's end screen (ui/fray_end_view.ts): the result, the eight
  // champions and the ways on, nothing under them.
  showFrayResult(result: FrayResult): void {
    if (!this.fray) return;
    if (this.escapeOverlay.classList.contains('open')) this.toggleEscapeMenu();
    this.fray.showResult(result);
    this.syncOverlay();
  }

  // Same-page teardown: the HUD tree and its stylesheet go; a floating
  // tooltip attached to a removed element must not be left hanging.
  dispose(): void {
    this.updateInvite?.(false);
    this.duel.clear();
    hideTooltip();
    this.royale?.dispose();
    this.fray?.dispose();
    this.stopScale();
    this.stopShort();
    this.stopThumbScale();
    window.removeEventListener(SETTINGS_EVENT, this.onSettings);
    window.removeEventListener('pointerdown', this.onGroundTap, true);
    this.social?.stop();
    this.rootEl.remove();
    this.styleEl.remove();
  }

  // The browser's answer to the landscape ask for this match
  // (game/orientation.ts): with the lock there is nothing left to ask, and
  // a refusal is the rotated view's to answer (game/rotated_view.ts)
  // unless the player turned it off. Called again whenever the request is
  // retried.
  setLandscapeLocked(locked: boolean): void {
    this.landscapeLock = locked ? 'granted' : 'refused';
    this.syncTurnNeeded();
  }

  private syncTurnNeeded(): void {
    this.rootEl.classList.toggle(
      'turn-needed',
      wallFallback(this.coarsePointer, this.landscapeLock, getSettings().rotatedView),
    );
  }

  // The turn wall stands right now (the stylesheet's own conditions).
  private turnWallUp(): boolean {
    return turnWallUp(
      this.coarsePointer,
      this.landscapeLock,
      getSettings().rotatedView,
      this.portrait?.matches ?? false,
    );
  }

  // The end screen of a match on the planet is up.
  private planetEndUp(): boolean {
    return this.royale?.resultShown() === true || this.fray?.resultShown() === true;
  }

  // An end screen is up, the 5v5's or the battle royale's: the HUD stands
  // down behind it (ui/end_screen.ts) and, as under the pause menu, the
  // keyboard is the screen's (game/menu_keys.ts), so Enter or Tab never
  // opens the chat or the scoreboard unseen behind it.
  endScreenUp(): boolean {
    return this.endOverlay.classList.contains('open') || this.planetEndUp();
  }

  // What stands over the match right now, for the practice clock
  // (game/practice_clock.ts); read every frame, so it reads classes only.
  covers(): MatchCover {
    return {
      turnWall: this.turnWallUp(),
      pauseMenu: this.escapeOverlay.classList.contains('open'),
      openingShop: this.openingShopUp && this.shop.classList.contains('open'),
    };
  }

  // One feedback box, wired to this match: what it sends is read when
  // Send is pressed, and a line sent in one place thanks the player in
  // both (ui/feedback_box.ts).
  private buildFeedback(where: FeedbackWhere): FeedbackBox {
    return buildFeedbackBox(
      <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string) => {
        const e = document.createElement(tag);
        e.className = cls;
        if (text !== undefined) e.textContent = text;
        return e;
      },
      {
        where,
        context: () => ({
          mode: this.mode,
          minutes: this.world.time / 60,
          finished: this.world.winner !== null,
          signedIn: !this.guest,
        }),
        onSent: () => {
          if (this.feedbackSent) return;
          this.feedbackSent = true;
          this.endFeedback?.markSent();
          this.pauseFeedback?.markSent();
        },
      },
    );
  }

  // The one place the shop opens or closes: the HUD's root says so too,
  // so what lives outside the HUD (the touch bar) can stand down.
  private setShopOpen(open: boolean): void {
    this.shop.classList.toggle('open', open);
    this.rootEl.classList.toggle('shop-open', open);
    if (!open) this.openingShopUp = false;
  }

  // While a skill point waits, the spell bar and its + stand above the open
  // shop and the shop ends over the bar (ui/opening_shop.ts barOverShop).
  private placeBarOverShop(points: number): void {
    const on = barOverShop({
      shopOpen: this.shop.classList.contains('open'),
      compact: this.rootEl.classList.contains('compact'),
      points,
    });
    this.rootEl.classList.toggle('bar-over-shop', on);
    if (!on || !this.bottomEl) return;
    const top = this.rootEl.getBoundingClientRect().top;
    const shopTop = this.shop.getBoundingClientRect().top - top;
    const barTop = this.bottomEl.getBoundingClientRect().top - top;
    this.rootEl.style.setProperty('--shop-over-bar', `${shopHeightOverBar(shopTop, barTop)}px`);
  }

  // A move given on the map (game/boot.ts): the opening shop steps aside
  // for it (ui/opening_shop.ts closesForMove).
  movedOnMap(): void {
    const shopOpen = this.shop.classList.contains('open');
    if (!closesForMove({ openingShopUp: this.openingShopUp, shopOpen })) return;
    this.setShopOpen(false);
    this.toast(shopAsideLine(this.coarsePointer));
    this.update();
  }

  toggleShop(): void {
    // No shop in a battle royale: loot is the build (ADR 0031). Nor in a
    // coach seat, whose bot buys its own.
    if (this.planet || !seatShops(this.guideMode)) return;
    const opening = !this.shop.classList.contains('open') && this.shopCalling();
    this.setShopOpen(!this.shop.classList.contains('open'));
    // The glowing Shop's first tap opens the opening shop proper: it
    // steps aside after the first buy and holds a practice clock.
    if (opening) {
      this.shopCallOpened = true;
      this.openingShopUp = true;
    }
    this.update();
  }

  // Whether the touch bar's Shop button glows (ui/opening_shop.ts).
  shopCalling(): boolean {
    const u = this.world.units.get(this.selfId);
    return shopCallOn({
      called: this.shopCalled,
      opened: this.shopCallOpened,
      items: u ? u.items.length : 0,
    });
  }

  toggleScoreboard(): void {
    // The two teams' table has nothing to say of fifty champions.
    if (this.planet) return;
    this.score.classList.toggle('open');
    this.update();
  }

  // A modal overlay is up (the pause menu or the end screen): what lives
  // outside the HUD stands down, like it does for the shop.
  private syncOverlay(): void {
    this.rootEl.classList.toggle(
      'overlay-open',
      this.escapeOverlay.classList.contains('open') ||
        this.endOverlay.classList.contains('open') ||
        this.planetEndUp(),
    );
    // The pause menu: what the HUD draws stands down behind it
    // (ui/pause_menu.ts), so only the dimmed match shows between its boxes.
    this.rootEl.classList.toggle('paused', this.escapeOverlay.classList.contains('open'));
    // And behind an end screen, the same way (ui/end_screen.ts).
    this.rootEl.classList.toggle('ended', this.endScreenUp());
  }

  // Something covers the HUD: the shop, the pause menu, the end screen or
  // the turn wall. The lane card, the feedback line and the controls hint
  // wait for it to lift, and their clocks with them.
  private nudgeBlocked(): boolean {
    return (
      this.shop.classList.contains('open') ||
      this.escapeOverlay.classList.contains('open') ||
      this.endOverlay.classList.contains('open') ||
      this.planetEndUp() ||
      this.turnWallUp()
    );
  }

  private stepHints(): void {
    if (this.hintsClock.faded || this.hintsHold === null) return;
    this.hintsClock = stepHints(
      this.hintsClock,
      this.world.time,
      hintsCovered(
        this.nudgeBlocked() || this.cardOverHints(),
        this.stepsInput === 'thumbs',
        this.rootEl.classList.contains('wait-globe'),
      ),
      this.hintsHold,
    );
    if (this.hintsClock.faded) this.hintsEl.classList.add('faded');
    this.placeFeedUnderHints();
  }

  // Measured only while the feed has a line to place, the few seconds a
  // kill shows in the hint's first seconds; the safe area moves the hint,
  // so its edge is read where it stands.
  private placeFeedUnderHints(): void {
    const thumbs = this.stepsInput === 'thumbs';
    if (thumbs && !this.hintsClock.faded && this.feed.childElementCount === 0) return;
    const top = feedTopUnderHints(
      thumbs,
      this.hintsClock.faded,
      thumbs ? this.hintsEl.offsetTop + this.hintsEl.offsetHeight : 0,
    );
    if (top === this.feedUnderHints) return;
    this.feedUnderHints = top;
    if (top === null) this.rootEl.style.removeProperty('--hints-feed-top');
    else this.rootEl.style.setProperty('--hints-feed-top', `${top}px`);
  }

  // Nothing to fight on the screen: no target held, no enemy champion near.
  private quiet(): boolean {
    const self = this.world.units.get(this.selfId);
    if (!self || this.targetFrame.classList.contains('open')) return false;
    return self.dead || !foeNear(self, this.world.units.values());
  }

  private stepNudge(guideUp: boolean): void {
    if (this.nudge.done && !this.nudgeEl.classList.contains('on')) return;
    // After the lane card, never beside it: one card in the slot at a time.
    const blocked =
      guideUp ||
      this.nudgeBlocked() ||
      !this.quiet() ||
      laneCardAhead(this.laneCard, this.guideMode, this.world.time);
    this.nudge = stepNudge(this.nudge, this.world.time, blocked);
    this.nudgeEl.classList.toggle('on', nudgeVisible(this.nudge, blocked));
  }

  // The seat's lane read again (a re-deal or a seat changing hands moves
  // it: the guide starts over and the card comes back), whether the
  // player got there, and the card's words and life. Nothing in a replay.
  private stepLaneGuide(
    self: { lane: LaneGuide['lane']; pos: Vec2; dead: boolean },
    guideUp: boolean,
  ): void {
    if (this.guideMode === 'watch' || this.planet || this.range) return;
    const prev = this.guide;
    this.guide = stepGuide(
      prev,
      this.world.map,
      this.selfTeam,
      self.lane,
      self.dead ? null : self.pos,
      this.world.units.values(),
    );
    if (prev !== null && prev.lane !== self.lane) this.laneCard = LANE_CARD_START;
    this.laneCard = laneCardOnReturn(
      this.laneCard,
      this.guide,
      this.guideMode,
      this.laneCardClosed,
    );
    const blocked = guideUp || this.nudgeBlocked() || self.dead;
    this.laneCard = stepLaneCard(this.laneCard, this.world.time, blocked, this.guide.arrived);
    const visible = laneCardVisible(this.laneCard, blocked);
    if (visible) {
      const call = laneCall(this.guide.lane, this.guideMode, {
        touch: this.coarsePointer,
        time: this.world.time,
        arrived: this.guide.arrived,
        again: this.laneCard.again === true,
      });
      if (this.laneTitleEl.textContent !== call.title) this.laneTitleEl.textContent = call.title;
      if (this.laneLineEl.textContent !== call.line) this.laneLineEl.textContent = call.line;
      this.laneCardEl.classList.toggle('still', !this.laneCardWalks());
    }
    this.laneCardEl.classList.toggle('on', visible);
  }

  // Whether a tap on the card walks: a person's seat, not there yet, with
  // somewhere to go.
  private laneCardWalks(): boolean {
    return (
      this.guideMode === 'play' &&
      this.guide !== null &&
      !this.guide.arrived &&
      this.guide.target !== null
    );
  }

  private endLaneCard(): void {
    this.laneCard = closeLaneCard(this.laneCard, this.world.time);
    this.laneCardEl.classList.remove('on');
  }

  // The guidance as it stands, for the minimap's stroke and the arrow
  // (game/boot.ts); null in a replay, and before the first update.
  laneGuide(): LaneGuide | null {
    return this.guideMode === 'watch' ? null : this.guide;
  }

  // A phone's guide card or its left column stands in the hint's corner: the
  // hint waits, and so does its clock, or it would fade without being read.
  private cardOverHints(): boolean {
    return (
      this.coarsePointer && (this.cardPlace === 'left' || this.stepsEl.classList.contains('on'))
    );
  }

  // Where a unit's feet and the top of its plate are drawn, in the stage's
  // pixels (game/boot.ts); null when it is not on the screen's side.
  setUnitEye(eye: UnitEye): void {
    this.unitEye = eye;
  }

  // The card clear of what the player must see: the open target's frame and
  // body, the tower whose reach they stand in (ui/card_place.ts). With no
  // card up its place is the top again. Ten times a second is enough.
  private placeCards(self: Readonly<Unit>, now: number): void {
    if (now - this.cardPlacedAt < 100) return;
    this.cardPlacedAt = now;
    const up = [this.laneCardEl, this.stepsEl, this.nudgeEl].some((c) =>
      c.classList.contains('on'),
    );
    const from = up ? this.cardPlace : 'top';
    const view = stageSizeOf(this.rootEl);
    const scale = effectiveUiScale(getSettings().uiScale, view.height);
    const width = view.width / scale;
    const framed = this.targetFrame.classList.contains('open');
    const keep: ScreenBox[] = framed ? [frameBox(width)] : [];
    for (const id of keptUnits(self, this.world.units.values(), framed ? this.targetId : null)) {
      const seen = this.unitEye?.(id);
      if (seen) keep.push(unitBox(seen.feet, seen.head, scale));
    }
    const place = placeCard(from, cardBoxes(width, this.coarsePointer), keep);
    this.cardPlace = place;
    this.rootEl.classList.toggle('cards-left', place === 'left');
    this.rootEl.classList.toggle('cards-right', place === 'right');
  }

  // Keep the lane arrow off whichever card currently owns this slot.
  laneCardRect(): ScreenRect | null {
    for (const card of [this.laneCardEl, this.stepsEl, this.nudgeEl]) {
      if (card.classList.contains('on')) return rectOnStage(card, card.getBoundingClientRect());
    }
    return null;
  }

  // The card's walk, as the host orders a move (game/boot.ts).
  setLaneWalk(walk: (p: Vec2) => void): void {
    this.laneWalk = walk;
  }

  // The recall key's press: the host's recall, the way B gives it.
  setRecall(press: () => void): void {
    this.recallPress = press;
  }

  private endNudge(): void {
    this.nudge = { ...this.nudge, done: true };
    this.nudgeEl.classList.remove('on');
  }

  // The first steps, one update (ui/first_steps.ts): what got done is
  // remembered by the browser and told to the seat report, and the step
  // up has priority over the feedback line.
  private stepFirstSteps(u: Readonly<Unit>): void {
    if (this.fray) return;
    if (this.royale) {
      this.stepRoyaleFirstSteps(u, this.royale);
      return;
    }
    if (this.rangeSteps) {
      this.stepRangeFirstSteps(u, this.rangeSteps);
      return;
    }
    if (stepsFinished(this.steps) && !this.stepsEl.classList.contains('on')) return;
    const view = this.stepsView(u);
    const prev = this.steps;
    this.steps = stepSteps(prev, view);
    const fresh = this.steps.done.filter((id) => !prev.done.includes(id));
    if (fresh.length > 0) {
      updateSettings({ stepsDone: [...new Set([...getSettings().stepsDone, ...fresh])] });
      for (const id of fresh) this.netHooks.sendStep?.(id);
    }
    const id = this.steps.current;
    const visible = showMatchStep(this.steps, view, this.laneCard.doneAt === null);
    if (id !== null && visible) {
      const line = stepLine(id, this.stepsInput);
      if (this.stepsLineEl.textContent !== line) this.stepsLineEl.textContent = line;
    }
    this.stepsEl.classList.toggle('on', visible);
    // A step that says B lights the key it names.
    this.recallSlot?.classList.toggle(
      'hint',
      visible && (id === 'recall' || id === 'go_shop' || id === 'low_health'),
    );
  }

  // The battle royale's first steps (ui/royale_steps.ts), in the same card
  // and under the same rules as the 5v5's: remembered by the browser on a
  // list of their own.
  private stepRoyaleFirstSteps(u: Readonly<Unit>, royale: RoyaleHud): void {
    const prev = this.royaleSteps;
    if (!prev) return;
    if (royaleStepsFinished(prev) && !this.stepsEl.classList.contains('on')) return;
    const view = royale.stepsView(u, this.nudgeBlocked());
    const next = stepRoyaleSteps(prev, view);
    this.royaleSteps = next;
    const fresh = next.done.filter((id) => !prev.done.includes(id));
    if (fresh.length > 0) {
      updateSettings({
        royaleStepsDone: [...new Set([...getSettings().royaleStepsDone, ...fresh])],
      });
      for (const id of fresh) this.netHooks.sendStep?.(id);
    }
    const id = next.current;
    const visible = royaleStepShows(next, view);
    if (id !== null && visible) {
      const line = royaleStepLine(
        id,
        this.stepsInput,
        getSettings().leftClickMoves,
        view.secondBreath,
      );
      if (this.stepsLineEl.textContent !== line) this.stepsLineEl.textContent = line;
      this.stepsEl.classList.toggle('below', this.nudgeEl.classList.contains('on'));
    }
    this.stepsEl.classList.toggle('on', visible);
  }

  // The Range's first steps (ui/range_steps.ts), in the same card: only a
  // learned spell is remembered, with the lane's list, since it is the
  // same act in a match.
  private stepRangeFirstSteps(u: Readonly<Unit>, prev: RangeStepsState): void {
    if (rangeStepsFinished(prev) && !this.stepsEl.classList.contains('on')) return;
    const time = this.world.time;
    const view = {
      time,
      covered: this.nudgeBlocked(),
      dead: u.dead,
      learned: (['Q', 'W', 'E'] as const).some((k) => effectiveRank(u, k) > 0),
      cast: (['Q', 'W', 'E', 'R'] as const).some((k) => (u.cooldowns[k] ?? 0) > time),
    };
    const next = stepRangeSteps(prev, view);
    this.rangeSteps = next;
    if (next.done.includes('learn') && !prev.done.includes('learn')) {
      const done = getSettings().stepsDone;
      if (!done.includes('learn')) updateSettings({ stepsDone: [...done, 'learn'] });
    }
    const id = next.current;
    const visible = id !== null && !view.covered && !view.dead;
    if (id !== null && visible) {
      const line = rangeStepLine(id, this.stepsInput);
      if (this.stepsLineEl.textContent !== line) this.stepsLineEl.textContent = line;
      this.stepsEl.classList.toggle('below', this.nudgeEl.classList.contains('on'));
    }
    this.stepsEl.classList.toggle('on', visible);
  }

  // What the first steps read of the match: the champion, what is near
  // it, and what covers the screen. Everything here is in the viewer's
  // sight already.
  private stepsView(u: Readonly<Unit>): StepsView {
    const time = this.world.time;
    const dist = (o: { pos: Vec2 }, p: Vec2): number => Math.hypot(o.pos.x - p.x, o.pos.z - p.z);
    let enemyMinionNear = false;
    let enemyChampionNear = false;
    const allyMinions: Readonly<Unit>[] = [];
    const enemyTowers: Readonly<Unit>[] = [];
    for (const o of this.world.units.values()) {
      if (o.dead || o.id === u.id) continue;
      // A summoned body draws a tower's fire as a minion does.
      if (o.kind === 'wight' && o.team === this.selfTeam) allyMinions.push(o);
      if (o.kind === 'minion') {
        if (o.team === this.selfTeam) allyMinions.push(o);
        else if (dist(o, u.pos) <= STEPS_MINION_NEAR_M) enemyMinionNear = true;
      } else if (o.kind === 'champion') {
        if (o.team !== this.selfTeam && dist(o, u.pos) <= STEPS_CHAMPION_NEAR_M) {
          enemyChampionNear = true;
        }
      } else if (o.kind === 'tower' && o.team !== this.selfTeam && !o.neutral) {
        enemyTowers.push(o);
      }
    }
    // The tower's own rule for its reach (src/sim/tower_ai.ts).
    const towerAlone = enemyTowers.some((t) => {
      const reaches = (o: Readonly<Unit>): boolean =>
        dist(o, t.pos) - t.radius - o.radius <= t.stats.attackRange;
      return reaches(u) && !allyMinions.some(reaches);
    });
    const suggestion = suggestedItem(u.championId, u.items);
    return {
      time,
      covered: this.nudgeBlocked(),
      dead: u.dead,
      level: u.level,
      skillPoints: u.skillPoints,
      learned: (['Q', 'W', 'E'] as const).some((k) => effectiveRank(u, k) > 0),
      cast: (['Q', 'W', 'E', 'R'] as const).some((k) => (u.cooldowns[k] ?? 0) > time),
      cs: u.cs,
      enemyMinionNear,
      enemyChampionNear,
      hpFrac: u.maxHp > 0 ? u.hp / u.maxHp : 1,
      towerAlone,
      atFountain: withinFountain(this.world.map, this.selfTeam, u.pos),
      canAffordSuggestion: suggestion !== null && u.gold >= effectiveItemCost(suggestion, u.items),
      recalling: u.statuses.some((st) => st.kind === 'recall' && st.until > time),
    };
  }

  // The player hid the guide: for good, until the settings bring it back.
  private hideFirstSteps(): void {
    this.steps = hideSteps(this.steps);
    if (this.royaleSteps) this.royaleSteps = hideRoyaleSteps(this.royaleSteps);
    if (this.rangeSteps) this.rangeSteps = hideGuide(this.rangeSteps);
    this.stepsEl.classList.remove('on');
    updateSettings({ stepsOff: true });
    this.netHooks.sendStep?.('off');
  }

  toggleEscapeMenu(): void {
    const open = this.escapeOverlay.classList.toggle('open');
    this.syncOverlay();
    this.updateInvite?.(open);
    settlePauseFocus(this.escapeOverlay, open);
    // Opened: the place and the level as they stand now, in any match the
    // server can answer for (the box stays hidden when it cannot).
    if (open) this.pauseLadder.refresh();
  }

  // Whether this match scores on the ladder (ADR 0027): match_start said
  // so, or it has banked points. A Guest's battle royale or Thornfray
  // scores from its first match, which the planet's start does not say.
  private scores(): boolean {
    if (this.pointsSeen || this.matchScores) return true;
    return this.guest && this.mode === 'online' && this.royaleVariant !== null;
  }

  isChatOpen(): boolean {
    return this.chatInput.style.display === 'block' || !!this.social?.active();
  }

  // A battle royale Graft card picked by its key (game/input.ts, 1 to 3):
  // true when an offer was open to take it.
  pickGraft(card: number): boolean {
    return this.royale?.pickGraft(card) ?? false;
  }

  // Wires the touch two-step cast: slot taps call these (boot provides them).
  setCastTaps(taps: { ability(key: AbilityKey): void; sigil(slot: number): void }): void {
    this.castTaps = taps;
  }

  setCastTouch(touch: CastTouch): void {
    this.castTouch = touch;
  }

  setSlotClick(click: (key: AbilityKey) => void): void {
    this.slotClick = click;
  }

  castPulse(key: AbilityKey, kind: CastPulse): void {
    const slot = this.slots.get(key);
    if (slot) lightSlot(slot.root, kind);
  }

  setFoeAttack(attack: (id: number) => void): void {
    this.foeAttack = attack;
  }

  stepOpening(hits: readonly HitNote[], falls: readonly RoyaleKill[]): number | null {
    const settings = getSettings();
    const input =
      this.stepsInput === 'mouse' && !settings.leftClickMoves ? 'right' : this.stepsInput;
    const target = this.royale?.stepOpening(hits, falls, settings.stepsOff, input) ?? null;
    if (target !== null) {
      // The seat can differ from the pick. Keep these local, even when
      // the shared tutorial was already completed on another champion.
      const id = this.world.units.get(this.selfId)?.championId;
      const done = new Set(settings.royaleStepsDone);
      done.add(OPENING_LEARNED);
      if (id && Object.hasOwn(CHAMPIONS, id)) done.add(championComboStep(id));
      if (done.size !== settings.royaleStepsDone.length)
        updateSettings({ royaleStepsDone: [...done] });
    }
    return target;
  }

  get openingFrame() {
    return this.royale?.openingFrame ?? null;
  }

  combatFeedback(call: DuelCall | null, recap: string): void {
    setText(this.duel.recap, recap);
    if (call) this.duel.show(call, getSettings().reducedEffects);
  }

  clearCombat(): void {
    this.duel.clear();
  }

  // Highlights the slot whose cast is armed; null clears every highlight.
  setArmedSlot(label: AbilityKey | 'D' | 'F' | null): void {
    this.rootEl.classList.toggle('aiming-spell', label !== null);
    for (const [key, s] of this.slots) s.root.classList.toggle('armed', key === label);
    for (const [i, s] of this.sigilSlots.entries()) {
      s.root.classList.toggle('armed', (i === 0 ? 'D' : 'F') === label);
    }
  }

  // The unit the player is attacking, mirrored into the target frame.
  setTarget(unitId: number | null): void {
    this.targetId = unitId;
  }

  // True while a modal owns the pointer; the camera must not edge-pan then.
  blocksCamera(): boolean {
    return (
      this.shop.classList.contains('open') ||
      this.escapeOverlay.classList.contains('open') ||
      this.endOverlay.classList.contains('open') ||
      this.planetEndUp()
    );
  }

  openChat(): void {
    this.chatInput.style.display = 'block';
    this.chatInput.focus();
  }

  private closeChat(): void {
    this.chatInput.style.display = 'none';
    this.chatInput.blur();
  }

  private look(team: TeamId): 0 | 1 {
    return teamLook(team, this.selfTeam);
  }

  pushChat(from: string, team: TeamId, text: string): void {
    const line = document.createElement('div');
    line.className = 'hud-chat-line';
    const name = this.social ? playerLink(from) : document.createElement('span');
    name.textContent = from;
    name.style.color = TEAM_TEXT_COLORS[this.look(team)] ?? '#c9d8ae';
    const body = document.createElement('span');
    body.textContent = text;
    line.append(name, ': ', body);
    this.chatLog.appendChild(line);
    while (this.chatLog.children.length > 6) this.chatLog.firstChild?.remove();
    window.setTimeout(() => line.remove(), 12000);
  }

  // A seat changing hands (ui/seat_lines.ts): a line of the kill feed, the
  // battle royale's or the 5v5's, the name in its team's color.
  pushSeatLine(line: SeatLine): void {
    if (line.kind === 'joined') this.social?.welcome(line.name);
    const own = this.fray ?? this.royale;
    if (own) {
      own.seatLine(line);
      return;
    }
    const entry = document.createElement('div');
    entry.className = 'hud-feed-entry seat-line';
    const who = document.createElement('span');
    who.textContent = line.name;
    who.style.color = TEAM_TEXT_COLORS[this.look(line.team)] ?? '#c9d8ae';
    const words = document.createElement('span');
    words.textContent = ` ${line.words}`;
    entry.append(who, words);
    this.feed.appendChild(entry);
    for (const old of seatLinesPast([...this.feed.querySelectorAll('.seat-line')])) old.remove();
    window.setTimeout(() => entry.remove(), SEAT_LINE_MS);
  }

  // The rings' edges: a creature rose, or fell to a team. Whose favor it
  // became is read off the stacks, the way the Boon's claim is read off
  // its expiry: the side whose total grew this frame made the kill; a
  // creature that fell to nobody's champion is nobody's claim.
  private announceRings(rings: readonly RingClock[], mine: FavorStacks, enemy: FavorStacks): void {
    // A favor is a team's claim: a battle royale has no teams to give one
    // to (ADR 0031), and its creatures say nothing of the kind.
    if (this.planet) return;
    const sum = (f: FavorStacks): number => ASPECT_IDS.reduce((n, a) => n + f[a], 0);
    const mineSum = sum(mine);
    const enemySum = sum(enemy);
    const mineWrath = this.world.teamWrath(this.selfTeam) ?? 0;
    const enemyWrath = this.world.teamWrath(otherTeam(this.selfTeam)) ?? 0;
    for (const clock of rings) {
      const up = clock.unitId !== null;
      const was = this.lastRingUp.get(clock.ring);
      const name = creatureName(clock.creature, clock.ascendant);
      if (was !== undefined && up !== was) {
        if (up) {
          this.announce(`The ${name} has risen`, aspectColor(clock.aspect, clock.ascendant).css);
          playSfx(`${clock.creature}_rise`, 0.82, { pitch: clock.ascendant ? 0.81 : 1 });
          announceVoice(
            clock.ascendant ? `${clock.creature}_ascendant_risen` : `${clock.creature}_risen`,
            true,
          );
        } else if (this.lastRingAscendant.get(clock.ring)) {
          // An Ascendant fell: whose Wrath moved forward this frame holds it.
          if (mineWrath > this.lastWrathMineUntil) {
            this.announce('Your team holds the Wrath', WRATH_COLOR.css);
            playSfx('objective_won', 0.85);
            announceVoice('wrath_ours', true);
          } else if (enemyWrath > this.lastWrathEnemyUntil) {
            this.announce('The enemy holds the Wrath', '#f5a3a3');
            playSfx('objective_lost', 0.85);
            announceVoice('wrath_theirs', true);
          }
        } else {
          const aspect = this.lastRingAspect.get(clock.ring) ?? clock.aspect ?? 'might';
          if (mineSum > this.lastFavorSum[0]) {
            this.announce(
              `Your team claims the ${favorClaimText(clock.creature, aspect)}`,
              '#ffd94a',
            );
            playSfx('objective_won', 0.85);
            announceVoice('favor_ours', true);
          } else if (enemySum > this.lastFavorSum[1]) {
            this.announce(
              `The enemy claims the ${favorClaimText(clock.creature, aspect)}`,
              '#f5a3a3',
            );
            playSfx('objective_lost', 0.85);
            announceVoice('favor_theirs', true);
          }
        }
      }
      this.lastRingUp.set(clock.ring, up);
      if (up) {
        this.lastRingAscendant.set(clock.ring, clock.ascendant);
        if (clock.aspect) this.lastRingAspect.set(clock.ring, clock.aspect);
      }
    }
    this.lastFavorSum = [mineSum, enemySum];
    this.lastWrathMineUntil = Math.max(this.lastWrathMineUntil, mineWrath);
    this.lastWrathEnemyUntil = Math.max(this.lastWrathEnemyUntil, enemyWrath);
  }

  // `keep`: the line holds its slot for its whole moment, and what is
  // announced meanwhile waits its turn. A Guest's first points say they are
  // on the ladder this way (showPoints), since they land with the very
  // things that announce themselves: a tower, a creature taken. The root
  // carries `announcing` while a line shows: the battle royale's open
  // Graft cards give it their title's line (ui/royale_cards_room.ts).
  announce(text: string, color = '#f2ffd9', holdMs = 2600, keep = false): void {
    const shown = this.announceLine.say({ text, color, holdMs }, keep, performance.now());
    if (shown) this.drawAnnounce(shown.text, shown.color);
  }

  private drawAnnounce(text: string, color: string): void {
    this.announceEl.textContent = text;
    this.announceEl.style.color = color;
    this.announceEl.style.opacity = '1';
    this.rootEl.classList.add('announcing');
    this.rootEl.classList.add('announce-cover');
  }

  private hideAnnounce(): void {
    this.announceEl.style.opacity = '0';
    this.rootEl.classList.remove('announcing');
  }

  // The two top rungs of the multikill ladder get a moment of their own
  // instead of the one-line announcement every event shares: it grows into
  // place, holds longer, and the pentakill is larger than the quadrakill,
  // so the eye climbs with the voice. Re-entrant: a second call restarts
  // the entrance rather than leaving a rung frozen on screen.
  private spotlight(look: MultikillLook): void {
    this.spotEl.textContent = look.text;
    this.spotEl.style.color = look.color;
    this.spotEl.classList.toggle('top', look.intensity >= 2);
    this.spotEl.classList.remove('on');
    // Reading the layout flushes the removal, so the transition replays.
    void this.spotEl.offsetWidth;
    this.spotEl.classList.add('on');
    this.spotUntil = performance.now() + look.holdMs;
    this.spotCoverUntil = performance.now() + spotCoverMs(look.holdMs);
    this.rootEl.classList.add('spotting');
  }

  // `must`: said in a Thornfray's games too, whose screen keeps to its own
  // few words: there a refused press is the slot's red pulse and its sound.
  toast(text: string, holdMs = 1800, must = false): void {
    if (this.fray && !must) return;
    this.toastEl.textContent = text;
    this.toastEl.style.opacity = '1';
    this.rootEl.classList.add('toast-cover');
    // A later toast keeps its own time, not an earlier one's.
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.style.opacity = '0';
      this.rootEl.classList.remove('toast-cover');
    }, holdMs);
  }

  // Where the shop is usable: on your fountain as the sim sees it (on the
  // Star Orchard the whole spawn terrace; src/sim/fountain.ts), or dead and
  // waiting for it (the sim waives the range check for a corpse, so death
  // is shopping time instead of dead time).
  private canShop(): boolean {
    const u = this.world.units.get(this.selfId);
    if (!u) return false;
    if (u.dead) return true;
    return withinFountain(this.world.map, u.team, u.pos);
  }

  private tryBuy(itemId: string): void {
    const u = this.world.units.get(this.selfId);
    if (!u) return;
    if (!this.canShop()) {
      playSfx('deny');
      this.toast('You must be at your fountain to buy.');
      return;
    }
    if (ITEMS[itemId]?.drink && !mayCarryDraught(u.items)) {
      playSfx('deny');
      this.toast(`You carry ${DRAUGHT_CARRY} drinks already.`);
      return;
    }
    const cost = effectiveItemCost(itemId, u.items);
    if (u.gold < cost) {
      playSfx('deny');
      this.toast(`Not enough gold: ${cost}g needed.`);
      return;
    }
    if (this.world.buyItem(this.selfId, itemId)) {
      playSfx('buy');
      // The first item bought, the opening shop steps aside for the match
      // (ui/opening_shop.ts); the shop is one press away all the same.
      if (this.openingShopUp && closesAfterBuy(u.gold - cost, [...u.items, itemId])) {
        this.setShopOpen(false);
        const name = ITEMS[itemId]?.name ?? 'Item';
        this.toast(`${name} bought. ${this.coarsePointer ? 'Tap Shop' : 'Press P'} to shop again.`);
      }
    }
    this.update();
  }

  // Drinks the Sapdraught in bag slot `slot` (a click on it, its number
  // key, the touch bar's Drink); a slot holding anything else does nothing.
  drinkSlot(slot: number): void {
    if (this.planet || !seatShops(this.guideMode)) return;
    const u = this.world.units.get(this.selfId);
    const itemId = u?.items[slot];
    if (!u || u.dead || !itemId || !ITEMS[itemId]?.drink) return;
    if (this.world.drinkItem(this.selfId, slot)) this.update();
    else this.toast('A drink is already working.');
  }

  // A bright pulse on the mana bar so "why did my key do nothing" has a
  // visible answer next to the number that explains it.
  flashMana(): void {
    this.manaBar.classList.remove('flash');
    void (this.manaBar as HTMLElement).offsetWidth;
    this.manaBar.classList.add('flash');
  }

  private selectShopItem(itemId: string): void {
    this.shopPickedSuggestion = false;
    this.shopSelected = itemId;
    this.lastDetailSig = '';
    this.update();
  }

  // The right-hand pane of the shop: stats, the build path with owned
  // components highlighted, what an item builds into, and the price the
  // player actually pays after component discounts.
  private renderShopDetail(u: Readonly<{ gold: number; items: readonly string[] }>): void {
    const d = this.shopDetail;
    d.textContent = '';
    const mk = (cls: string, text?: string): HTMLElement => {
      const e = document.createElement('div');
      e.className = cls;
      if (text !== undefined) e.textContent = text;
      return e;
    };
    const def = this.shopSelected ? ITEMS[this.shopSelected] : undefined;
    if (!def) {
      d.appendChild(
        mk(
          'hud-detail-empty',
          'Select an item to see its stats, build path, and price. ' +
            'Finished items combine two components; owning a component discounts the upgrade. ' +
            'Attack Damage powers basic attacks and physical abilities; Ability Power boosts ' +
            'ability scaling; Armor cuts physical damage taken and Magic Resist cuts magic.',
        ),
      );
      return;
    }

    const head = mk('hud-detail-head');
    const bigIcon = document.createElement('img');
    bigIcon.src = itemIconUrl(def);
    bigIcon.width = 72;
    bigIcon.height = 72;
    const title = mk('');
    title.append(
      mk('hud-detail-name', def.name),
      mk(
        'hud-detail-tier',
        def.drink
          ? 'Drink'
          : def.tier === 1
            ? 'Component'
            : def.tier === 2
              ? 'Finished item'
              : 'Legendary upgrade',
      ),
    );
    head.append(bigIcon, title);
    d.appendChild(head);
    d.appendChild(
      mk(
        'hud-detail-stats',
        def.drink
          ? `${def.drink.heal} health over ${def.drink.seconds} s. Click it in your bag, ` +
              'or press its number, to drink it anywhere.'
          : statLabel(def.stats),
      ),
    );
    // What a legendary does beside its stats, in words: a finger has no
    // hover to read it from the card's tooltip.
    const passive = ITEM_PASSIVES[def.id];
    if (passive) {
      const line = mk('hud-detail-passive');
      line.append(mk('name', passive.name), mk('', passive.description));
      d.appendChild(line);
    }

    const buildIcon = (itemId: string, owned: boolean): HTMLElement => {
      const item = ITEMS[itemId];
      const wrap = mk(owned ? 'hud-build-icon owned' : 'hud-build-icon');
      const img = document.createElement('img');
      if (item) img.src = itemIconUrl(item);
      wrap.appendChild(img);
      if (owned) {
        const tick = document.createElement('span');
        tick.className = 'tick';
        wrap.appendChild(tick);
      }
      if (item) {
        attachTooltip(wrap, () => describeItem(item, statLabel(item.stats)));
        wrap.addEventListener('click', () => this.selectShopItem(itemId));
      }
      return wrap;
    };

    if (def.buildsFrom && def.buildsFrom.length > 0) {
      d.appendChild(mk('hud-build-label', 'Build path'));
      const row = mk('hud-build-row');
      // Greedy match against the inventory so duplicates highlight one each.
      const pool = [...u.items];
      def.buildsFrom.forEach((compId, i) => {
        if (i > 0) row.appendChild(mk('op', '+'));
        const at = pool.indexOf(compId);
        const owned = at !== -1;
        if (owned) pool.splice(at, 1);
        row.appendChild(buildIcon(compId, owned));
      });
      row.appendChild(mk('op', '='));
      row.appendChild(buildIcon(def.id, false));
      d.appendChild(row);
    }

    const into = ITEM_LIST.filter((i) => (i.buildsFrom ?? []).includes(def.id));
    if (into.length > 0) {
      d.appendChild(mk('hud-build-label', 'Builds into'));
      const row = mk('hud-build-row');
      for (const item of into) row.appendChild(buildIcon(item.id, false));
      d.appendChild(row);
    }

    const eff = effectiveItemCost(def.id, u.items);
    const costBox = mk('hud-detail-cost');
    if (eff < def.cost) {
      costBox.append(
        mk('pay', `You pay ${eff}g`),
        mk('full', `Combined cost ${def.cost}g; your components cover the rest.`),
      );
    } else {
      costBox.appendChild(mk('pay', `Price ${def.cost}g`));
    }
    d.appendChild(costBox);

    const shopOk = this.canShop();
    const buy = document.createElement('button');
    buy.type = 'button';
    buy.className = 'hud-buy';
    buy.textContent = `Buy (${eff}g)`;
    const full = def.drink !== undefined && !mayCarryDraught(u.items);
    buy.disabled = !shopOk || u.gold < eff || full;
    buy.addEventListener('click', () => this.tryBuy(def.id));
    // Why it cannot be bought rides with the button, which a phone pins to
    // the foot of the page.
    const foot = mk('hud-buy-foot');
    foot.appendChild(buy);
    if (!shopOk) foot.appendChild(mk('hud-buy-why', 'Return to your fountain to buy.'));
    else if (full) foot.appendChild(mk('hud-buy-why', `You carry ${DRAUGHT_CARRY} already.`));
    else if (u.gold < eff)
      foot.appendChild(mk('hud-buy-why', `You need ${Math.ceil(eff - u.gold)} more gold.`));
    d.appendChild(foot);
  }

  // One feed line per champion death, team-colored.
  pushKills(kills: readonly RoyaleKill[]): void {
    if (kills.length === 0) return;
    // The battle royale's deaths take their own path (royaleKills): every
    // champion for themself, named by the death itself.
    if (this.fray) {
      this.frayKills(kills, this.fray);
      return;
    }
    if (this.royale) {
      this.royaleKills(kills, this.royale);
      return;
    }
    const rows = this.world.scoreboard();
    const rowOf = (id: number) => rows.find((r) => r.unitId === id);
    // Who a line is about: the person when a person holds the seat, the
    // champion otherwise.
    const who = (r: { player: string | null; name: string }) => r.player ?? r.name;
    for (const k of kills) {
      const victimRow = rowOf(k.unitId);
      if (!victimRow) continue;
      if (!this.sawFirstBlood) {
        this.sawFirstBlood = true;
        this.announce('First blood');
        announceVoice('first_blood', true);
      }
      // Every champion death feeds the ladder, not only your own kills:
      // champion deaths reach both teams (server/snapshot.ts), so an
      // enemy's quadrakill is counted and called on your screen too. A
      // killer with no scoreboard row is a tower or a wave, which holds no
      // chain of its own.
      const call = this.multikill.record(
        k.unitId,
        rowOf(k.killerId) ? k.killerId : null,
        this.world.time,
      );
      const look = call ? multikillLook(call.tier) : null;
      // A rung you can hear: your own at any height, or one loud enough
      // that the whole match is told.
      const shout = look && (call?.killerId === this.selfId || look.everyone) ? look : null;

      if (k.unitId === this.selfId) {
        playSfx('death');
        if (!shout) announceVoice('self_slain', true, true);
        // Death recap: who did it, and who helped inside the assist window
        // (recentDamagers is live offline; online it may be empty).
        const killerRow2 = rowOf(k.killerId);
        const killerUnit2 = this.world.units.get(k.killerId);
        let recap = killerRow2
          ? `Killed by ${who(killerRow2)}`
          : killerUnit2?.kind === 'tower'
            ? 'Killed by a tower'
            : killerUnit2?.kind === 'warden'
              ? 'Killed by the Warden'
              : killerUnit2?.kind === 'creature' && killerUnit2.creatureId
                ? `Killed by the ${CREATURES[killerUnit2.creatureId].name}`
                : killerUnit2?.kind === 'camp' && killerUnit2.campKind
                  ? `Killed by the ${CAMPS[killerUnit2.campKind].name}`
                  : 'Killed by minions';
        const me = this.world.units.get(this.selfId);
        if (me) {
          const helpers = me.recentDamagers
            .filter((r) => r.id !== k.killerId && this.world.time - r.at <= 10)
            .map((r) => {
              const hit = rowOf(r.id);
              return hit ? who(hit) : undefined;
            })
            .filter((n): n is string => n !== undefined);
          if (helpers.length > 0) recap += ` (with ${helpers.join(', ')})`;
        }
        this.deathRecap = recap;
      } else if (k.killerId === this.selfId) {
        playSfx('kill');
        if (!shout) {
          // Kill confirmation, center screen in gold. The voice never names
          // the champion (playtest round 3: a roster of ten invented names
          // read aloud is noise, and the line runs long enough to still be
          // talking over the next fight). Side and outcome is all it calls;
          // the kill feed and the center text carry the name.
          this.announce(`You killed ${victimRow.name}`, '#ffd94a');
          announceVoice('self_kill', true, true);
        }
      } else if (!shout) {
        if (victimRow.team !== this.selfTeam) {
          // An enemy vanishing off the screen is ambiguous: dead, or escaped
          // into the fog? The voice settles it even when the takedown was a
          // teammate's, which is the whole point of calling it.
          announceVoice('enemy_slain', false, true);
        } else {
          announceVoice('ally_slain', false, true);
        }
      }
      // The ladder speaks last and alone: a rung REPLACES the ordinary call
      // rather than talking over it, so nobody hears half of "You have been
      // slain" cut short by a quadrakill.
      if (shout) {
        if (shout.spotlight) this.spotlight(shout);
        else this.announce(shout.text, shout.color);
        announceVoice(shout.voice, true, true, shout.intensity);
      }
      const killerRow = rowOf(k.killerId);
      let killerName = killerRow ? who(killerRow) : 'The lane';
      let killerColor = killerRow ? TEAM_TEXT_COLORS[this.look(killerRow.team)] : '#c9d8ae';
      if (!killerRow) {
        const killerUnit = this.world.units.get(k.killerId);
        if (killerUnit?.kind === 'tower') killerName = 'A tower';
        else if (killerUnit?.kind === 'minion') killerName = 'Minions';
        if (killerUnit) killerColor = TEAM_TEXT_COLORS[this.look(killerUnit.team)];
      }
      const entry = document.createElement('div');
      entry.className = 'hud-feed-entry';
      const killer = document.createElement('span');
      killer.textContent = killerName;
      killer.style.color = killerColor ?? '#c9d8ae';
      const middle = document.createElement('span');
      middle.textContent = ' killed ';
      const victim = document.createElement('span');
      victim.textContent = who(victimRow);
      victim.style.color = TEAM_TEXT_COLORS[this.look(victimRow.team)] ?? '#c9d8ae';
      entry.append(killer, middle, victim);
      this.feed.appendChild(entry);
      window.setTimeout(() => entry.remove(), 6000);
    }
  }

  // The battle royale's deaths: the own death and the own takedown said
  // and heard, the recap under SLAIN, every champion's death a line of the
  // feed with its bot marks or one more folded "elsewhere", and the loud
  // moments it calls (ui/royale_hud_moments.ts): First blood, the double
  // and the triple, a run Ablaze, Payback. A call that speaks replaces the
  // ordinary line's voice rather than talking over it. A camp or a
  // creature dying is no takedown and says nothing. Names come with the
  // death on the wire, since the feed names champions this screen never
  // saw.
  private royaleKills(kills: readonly RoyaleKill[], royale: RoyaleHud): void {
    for (const k of kills) {
      const { calls, champion } = royale.kill(k);
      const spoken = calls.some((c) => c.voice !== undefined);
      if (k.unitId === this.selfId) {
        playSfx('death');
        if (!spoken) announceVoice('self_slain', true, true);
        this.deathRecap =
          k.killerId === k.unitId || k.killerId === 0
            ? 'Burned by the Dusk'
            : this.royaleVariant === 'respawn'
              ? this.respawnRecap(k, royale)
              : `Taken down by ${royale.killerName(k)}`;
      } else if (k.killerId === this.selfId && champion) {
        this.royaleLife.tookDown();
        playSfx('kill');
        this.announce(`You took down ${royale.victimName(k)}`, '#ffd94a');
        if (!spoken) announceVoice('self_kill', true, true);
      }
      royale.play(calls);
    }
  }

  // A Thornfray's deaths: a line of the feed each, the own fall and the own
  // takedown heard. What they are worth is told by its layer.
  private frayKills(kills: readonly RoyaleKill[], fray: FrayHud): void {
    for (const k of kills) {
      if (!fray.kill(k)) continue;
      if (k.unitId === this.selfId) {
        playSfx('death');
        announceVoice('self_slain', true, true);
      } else if (k.killerId === this.selfId) {
        playSfx('kill');
        announceVoice('self_kill', true, true);
      }
    }
  }

  // Respawn's recap: who, and how close it was. The killer's body is read
  // as last seen (ui/royale_life.ts SeenChampions), the death having taken
  // the sight that showed it, and frozen in the line.
  private respawnRecap(k: RoyaleKill, royale: RoyaleHud): string {
    const time = this.world.time;
    const body = this.royaleSeen.body(k.killerId, this.world.units.get(k.killerId), time);
    const def = body ? this.world.championDef(body.championId) : null;
    return royaleRecap(
      royale.killerName(k),
      body && def
        ? {
            champion: def.name,
            level: body.level,
            hpShare: body.maxHp > 0 ? body.hp / body.maxHp : 0,
          }
        : null,
    );
  }

  // Called once per world tick.
  // The status row's chips, one element a key, kept across frames: a new
  // key gets an element, a kept one has its number and its tip refreshed,
  // a gone one leaves. Rebuilding the row every frame destroyed the chip
  // under the mouse before its tooltip could show.
  private reconcileChips(wanted: { key: string; face: ChipFace; look: ChipLook | null }[]): void {
    const alive = new Set(wanted.map((w) => w.key));
    for (const child of [...this.statusRow.children]) {
      if (!alive.has((child as HTMLElement).dataset.key ?? '')) child.remove();
    }
    let cursor = 0;
    for (const w of wanted) {
      let box = [...this.statusRow.children].find(
        (c) => (c as HTMLElement).dataset.key === w.key,
      ) as HTMLElement | undefined;
      if (!box) {
        box = document.createElement('span');
        box.className = 'hud-chip';
        box.dataset.key = w.key;
        const glyph = document.createElement('span');
        glyph.className = 'hud-chip-glyph';
        const sub = document.createElement('span');
        sub.className = 'hud-chip-sub';
        const tip = document.createElement('span');
        tip.className = 'hud-chip-tip';
        box.append(glyph, sub, tip);
      }
      if (w.look) {
        box.style.borderColor = w.look.border;
        box.style.color = w.look.color;
        box.style.background = w.look.background;
      }
      const [glyph, sub, tip] = box.children as unknown as [HTMLElement, HTMLElement, HTMLElement];
      if (glyph.textContent !== w.face.glyph) glyph.textContent = w.face.glyph;
      if (sub.textContent !== w.face.sub) sub.textContent = w.face.sub;
      sub.style.display = w.face.sub ? '' : 'none';
      if (tip.textContent !== w.face.tip) tip.textContent = w.face.tip;
      const at = this.statusRow.children[cursor];
      if (at !== box) this.statusRow.insertBefore(box, at ?? null);
      cursor += 1;
    }
  }

  update(): void {
    if (this.updateInvite && this.escapeOverlay.classList.contains('open')) this.updateInvite(true);
    const u = this.world.units.get(this.selfId);
    if (!u) return;

    if (!this.openedOpeningShop) {
      this.openedOpeningShop = true;
      // Only at the top of a live match, and not over the Range's posts
      // (ui/opening_shop.ts).
      const opening = openingShop({
        time: this.world.time,
        finished: this.world.winner !== null,
        guide: this.guideMode,
        range: this.range,
        touch: this.coarsePointer,
      });
      if (opening === 'call') {
        this.shopCalled = true;
        this.toast(SHOP_CALL_LINE);
      } else if (opening === 'open') {
        this.setShopOpen(true);
        this.openingShopUp = true;
      } else if (opening === 'late') {
        // The feedback line likewise: the start of a match only.
        this.nudge = { ...this.nudge, done: true };
      }
    }
    // The lane card is not held to the top of the match: a slow load, a
    // rejoin and a newcomer dropped into a seat are all told their lane.
    // In 5v5 resolve the tutorial first. A waiting lane call only starts
    // its timer when the player can see it. Other modes keep their layout.
    const lanes = !this.planet && !this.range;
    if (lanes) this.stepFirstSteps(u);
    const guideUp = lanes && this.stepsEl.classList.contains('on');
    this.stepLaneGuide(u, guideUp);
    this.stepNudge(guideUp);
    if (!lanes) this.stepFirstSteps(u);
    this.stepHints();

    if (this.spotUntil !== 0 && performance.now() > this.spotUntil) {
      this.spotUntil = 0;
      this.spotEl.classList.remove('on');
    }
    if (this.spotCoverUntil !== 0 && performance.now() > this.spotCoverUntil) {
      this.spotCoverUntil = 0;
      this.rootEl.classList.remove('spotting');
    }
    const announced = this.announceLine.step(performance.now());
    if (announced === 'hide') this.hideAnnounce();
    else if (announced) this.drawAnnounce(announced.text, announced.color);
    // Keep the prompt clear of announcements until they have faded.
    this.rootEl.classList.toggle(
      'announce-cover',
      this.announceLine.covers(performance.now(), ANNOUNCE_FADE_S * 1000),
    );

    const waveIn = lanes ? firstWaveIn(this.world.time) : 0;
    if (!this.sawBattleBegin && waveIn === 0) {
      this.sawBattleBegin = true;
      this.announce('Battle begins');
      announceVoice('minions_spawned');
    }
    const towerCount = [...this.world.units.values()].filter((x) => x.kind === 'tower').length;
    if (!this.planet && this.lastTowerCount !== null && towerCount < this.lastTowerCount) {
      this.announce('A tower has fallen');
      playSfx('tower');
      announceVoice('tower_fallen');
    }
    this.lastTowerCount = towerCount;

    const total = Math.max(0, Math.floor(this.world.time));
    const clock = `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
    // Elapsed time at the top of the screen, on the team score box.
    this.teamScore.setClock(clock, waveIn);
    // The Warden clock rides the meta line; state edges drive announcements
    // (works identically offline and online, no extra wire events). The
    // Boon is a team's claim: a battle royale never announces its edges
    // (ADR 0031), and hides the line.
    if (this.planet) this.lastWardenUp = null;
    const objAt = this.world.objectiveSpawnAt();
    const wardenUp = objAt === null;
    const rings = this.world.ringClocks();
    const pit = this.world.wardenPit() ?? undefined;
    // A phone has room for one clock at a size that reads (ui/objective_line.ts).
    const objective = this.stepsInput === 'thumbs' ? nextObjective : objectiveLine;
    setText(this.metaText, this.range ? '' : objective(rings, objAt, this.world.time, pit));
    const mineBoon = this.world.teamBuff(this.selfTeam);
    const enemyBoon = this.world.teamBuff(otherTeam(this.selfTeam));
    if (this.lastWardenUp !== null && wardenUp !== this.lastWardenUp) {
      if (wardenUp) {
        this.announce(
          pit ? `The Warden has awoken at the ${pit.name}` : 'The Warden has awoken',
          '#d8a6f5',
        );
        playSfx('warden_rise', 0.82);
        announceVoice('warden_awoken', true);
      } else if (mineBoon && mineBoon.until > this.lastBoonMineUntil) {
        // Whoever's expiry jumped forward this frame made the kill; the old
        // heuristic (mine still long-lived) misread a refreshed own Boon as
        // OUR claim when the enemy took the pit.
        this.announce("Your team claims the Warden's Boon", '#ffd94a');
        playSfx('objective_won', 0.85);
        announceVoice('boon_ours', true);
      } else {
        this.announce("The enemy claims the Warden's Boon", '#f5a3a3');
        playSfx('objective_lost', 0.85);
        announceVoice('boon_theirs', true);
      }
    }
    this.lastWardenUp = wardenUp;
    if (mineBoon) this.lastBoonMineUntil = Math.max(this.lastBoonMineUntil, mineBoon.until);
    if (enemyBoon) this.lastBoonEnemyUntil = Math.max(this.lastBoonEnemyUntil, enemyBoon.until);
    const mineFavors = this.world.teamFavors(this.selfTeam);
    const enemyFavors = this.world.teamFavors(otherTeam(this.selfTeam));
    this.announceRings(rings, mineFavors, enemyFavors);
    setText(this.levelBadge, String(u.level));
    setText(this.goldText, `${Math.floor(u.gold)}g`);
    if (this.lastLevel !== -1 && u.level > this.lastLevel) {
      playSfx('levelup');
      this.levelBadge.classList.remove('pop');
      void this.levelBadge.offsetWidth;
      this.levelBadge.classList.add('pop');
    }
    this.lastLevel = u.level;
    this.health.update(u, this.world.time);
    this.manaFill.style.transform = `scaleX(${Math.max(0, u.mana / u.maxMana)})`;
    setText(this.manaText, `${Math.floor(u.mana)} / ${Math.round(u.maxMana)}`);
    const xpFrac = u.level >= MAX_LEVEL ? 1 : Math.min(1, u.xp / xpForNext(u.level));
    this.xpFill.style.transform = `scaleX(${xpFrac})`;
    setText(
      this.xpText,
      u.level >= MAX_LEVEL ? 'max level' : `XP ${Math.floor(u.xp)} / ${xpForNext(u.level)}`,
    );

    // Every chip is an icon (chip_text.ts): a glyph, a small number, and
    // the whole fact in a tooltip on hover; the row of full sentences took
    // too much of the screen (the maintainer, after the forest round). The
    // chips are gathered here and reconciled by key below, so an element
    // survives from frame to frame and the hover holds on it.
    const wanted: { key: string; face: ChipFace; look: ChipLook | null }[] = [];
    const chip = (key: string, face: ChipFace, look: ChipLook | null): void => {
      wanted.push({ key, face, look });
    };
    const enemyLook = { border: '#e86a7a', color: '#ffc8ce', background: '#3d1a20' };
    const resource =
      !u.dead && this.guideMode === 'play' ? meter(u.championId, u.passiveStacks) : null;
    // Keep progress on the passive emblem. Thumbs and battle royale have
    // no emblem, so they use the existing status row instead.
    if (this.duel.meter.parentElement) {
      setText(this.duel.meter, resource?.sub ?? '');
      this.duel.meter.classList.toggle('ready', resource?.sub === 'Ready');
    } else if (resource) {
      chip(
        'passive',
        resource,
        resource.sub === 'Ready'
          ? { border: '#ffca58', color: '#ffe29a', background: '#47270d' }
          : { border: '#6586a1', color: '#d9efff', background: '#11233a' },
      );
    }
    const army = packChip(this.world.units.values(), this.selfId);
    if (army) chip('army', army, { border: '#6fc8ff', color: '#d9f2ff', background: '#10293a' });
    // The Warden's Boon is a team buff, not a Status: its chips are built
    // here, and they SAY what the buff does. The enemy's shows too: a team
    // hitting 8 or 16 percent harder is a fact a player must see to respect.
    if (mineBoon) {
      const pct = Math.round(BOON_DAMAGE_PER_STACK * mineBoon.stacks * 100);
      chip('boon', boonChipFace(pct, mineBoon.until - this.world.time, false), {
        border: '#a06ae8',
        color: '#e6c8ff',
        background: '#2c1a3d',
      });
    }
    if (enemyBoon) {
      const pct = Math.round(BOON_DAMAGE_PER_STACK * enemyBoon.stacks * 100);
      chip('boon-enemy', boonChipFace(pct, enemyBoon.until - this.world.time, true), enemyLook);
    }
    // The Wrath (CONTEXT.md) is a team fact like the Boon: a chip that says
    // what it does, the enemy's too, since an execute line is a fact a
    // player must see to respect.
    for (const [enemy, until] of [
      [false, this.world.teamWrath(this.selfTeam)],
      [true, this.world.teamWrath(otherTeam(this.selfTeam))],
    ] as const) {
      if (until === null) continue;
      chip(
        enemy ? 'wrath-enemy' : 'wrath',
        wrathChipFace(wrathChipText(until, this.world.time), until - this.world.time, enemy),
        enemy
          ? enemyLook
          : { border: WRATH_COLOR.css, color: WRATH_COLOR.css, background: WRATH_COLOR.dark },
      );
    }
    // The favors (CONTEXT.md: Favor) are team facts like the Boon: a chip
    // each, saying what it does, the enemy's too.
    for (const [enemy, stacks] of [
      [false, mineFavors],
      [true, enemyFavors],
    ] as const) {
      for (const favor of favorChips(stacks)) {
        const look = aspectColor(favor.aspect);
        chip(
          `favor-${enemy ? 'enemy-' : ''}${favor.aspect}`,
          favorChipFace(favor.aspect, favor.stacks, favor.text, enemy),
          enemy ? enemyLook : { border: look.css, color: look.css, background: look.dark },
        );
      }
    }
    // A status an aura keeps renewing shows without a countdown
    // (chip_text.ts AuraWatch: Torv's own Bulwark read "Boost 1s" all match).
    const seen = new Map<string, number>();
    const standing = new Map<string, number>();
    const shown: [Status, string, number][] = [];
    const live = u.statuses.filter((s) => s.until > this.world.time && !isFray(s));
    const snowLine = this.snowLine.step(live.some((s) => s.kind === 'snowball'));
    if (snowLine && this.guideMode === 'play') this.announce(snowLine, '#dff0ff', 4200);
    for (const s of this.fray ? onePerKind(live.filter(answered)) : live) {
      const n = (seen.get(s.kind) ?? 0) + 1;
      seen.set(s.kind, n);
      const key = statusKey(s, n);
      standing.set(key, s.until - this.world.time);
      shown.push([s, key, n]);
    }
    this.auraWatch.step(standing);
    // A Respawn Arrival's Grace counts to its floor, then waits on a move.
    const graceFrom = this.planet ? ownGraceFloor(this.world.royaleView?.(), this.selfId) : null;
    for (const [s, key, n] of shown) {
      const face =
        s.kind === 'untargetable' && graceFrom !== null
          ? graceWaitChip(graceFrom, this.world.time)
          : statusChip(s, this.world.time, this.auraWatch.held(key));
      chip(`status-${s.kind}-${n}`, face, null);
    }
    this.reconcileChips(wanted);

    const def = u.championId ? this.world.championDef(u.championId) : null;
    for (const key of KEYS) {
      const slot = this.slots.get(key);
      if (!slot) continue;
      const rank = effectiveRank(u, key);
      const offer = seatCasts(this.guideMode) && rankable(u, key);
      const maxRank = key === 'R' ? ULT_MAX_RANK : BASIC_MAX_RANK;
      const face = chargeFace(
        def?.abilities[key],
        u.charges[key],
        u.cooldowns[key] ?? 0,
        this.world.time,
      );
      const recast = activeRecast(u, key, this.world.time);
      slot.root.classList.toggle('recast', !!recast);
      // A spell not learned yet stands grey, so the first one learned lights up.
      slot.root.classList.toggle('unlearned', rank <= 0);
      const remaining = recast ? 0 : face.remaining;
      const showCount = face.count !== null && rank > 0;
      slot.charges.style.display = showCount ? 'flex' : 'none';
      if (showCount) setText(slot.charges, String(face.count));
      if (rank <= 0) {
        // R waits on champion level; basics wait on a skill point, which a
        // coach seat leaves to its bot (game/seat_casts.ts).
        const lock = unlearnedFace({
          ultWaitsLevel: key === 'R' && u.level < ULT_RANK_LEVELS[0]! ? ULT_RANK_LEVELS[0]! : null,
          offer,
          separateButton: offer && !this.coarsePointer,
        });
        paintCooldown(slot.cd, 0, 0, lock);
      } else if (recast) {
        paintCooldown(
          slot.cd,
          recast.until - this.world.time,
          def?.abilities[key].recast?.window ?? 0,
        );
      } else {
        const duration = abilityDuration(
          def?.abilities[key],
          rank,
          u.charges[key],
          u.cooldowns[key] ?? 0,
        );
        paintCooldown(slot.cd, remaining, duration);
      }
      // Rank pips and the skill-point "+" button.
      if (slot.pips.childElementCount !== maxRank) {
        slot.pips.textContent = '';
        for (let i = 0; i < maxRank; i++) {
          const pip = document.createElement('div');
          pip.className = 'hud-slot-pip';
          slot.pips.appendChild(pip);
        }
      }
      for (let i = 0; i < slot.pips.childElementCount; i++) {
        (slot.pips.children[i] as HTMLElement).classList.toggle('on', i < rank);
      }
      // The sim's rule for a skill point (ui/slot_tap.ts).
      // A coach seat leaves the ranks to its bot (game/seat_casts.ts).
      slot.root.classList.toggle('rankable', offer);
      slot.up.style.display = offer ? 'block' : 'none';
      const cost = def && !recast ? def.abilities[key].manaCost : 0;
      slot.root.classList.toggle('nomana', u.mana < cost);
      // In a battle royale's fight, the spells glow until the first cast.
      this.spellCall.step(key, remaining > 0);
      const ready = this.royale !== null && !u.dead && rank > 0 && remaining <= 0 && u.mana >= cost;
      const sinceHit = this.royale?.sinceHit(this.world.time) ?? null;
      const opening = this.openingFrame;
      slot.root.classList.toggle(
        'call',
        seatCasts(this.guideMode) &&
          (opening === null
            ? this.spellCall.calls(sinceHit, ready)
            : ready && (key === 'Q' ? opening.qReady : key === 'E' && opening.follow === 'E')),
      );
    }

    for (let i = 0; i < this.sigilSlots.length; i++) {
      const slot = this.sigilSlots[i]!;
      const remaining = (u.sigilCooldowns[i] ?? 0) - this.world.time;
      const sigil = u.sigils[i];
      paintCooldown(slot.cd, remaining, sigil ? (SIGILS[sigil]?.cooldown ?? 0) : 0);
    }

    const drinking = draughtLeft(u, this.world.time) > 0;
    const fray = frayBadge(this.world, u.id);
    for (let i = 0; i < this.invSlots.length; i++) {
      const itemId = u.items[i];
      const slot = this.invSlots[i]!;
      const def = itemId ? ITEMS[itemId] : undefined;
      slot.classList.toggle('full', itemId !== undefined);
      // Fray's foes on Throngbreaker's slot, the first of two (fray_badge.ts).
      if (fray > 0 && i === u.items.indexOf(FRAY_ITEM)) slot.dataset.foes = String(fray);
      else delete slot.dataset.foes;
      // A Sapdraught waits greyed while another is being drunk.
      slot.classList.toggle('waiting', def?.drink !== undefined && drinking);
      if (def) {
        setText(slot, '');
        slot.style.backgroundImage = `url(${itemIconUrl(def)})`;
        slot.style.backgroundSize = 'cover';
      } else {
        setText(slot, itemId ? itemInitials(itemId) : '');
        slot.style.backgroundImage = '';
      }
    }

    this.placeBarOverShop(u.skillPoints);
    if (this.shop.classList.contains('open')) {
      const shopOk = this.canShop();
      // The next item of the build a house bot of this champion follows
      // (ui/shop_suggestion.ts), lit, and shown in the detail pane with
      // its Buy button until the player picks something of their own.
      const suggestion = suggestedItem(u.championId, u.items);
      if (
        suggestion !== null &&
        (this.shopSelected === null ||
          (this.shopPickedSuggestion && this.shopSelected !== suggestion))
      ) {
        this.shopSelected = suggestion;
        this.shopPickedSuggestion = true;
        this.lastDetailSig = '';
      }
      this.shopStatus.textContent = u.dead
        ? 'Dead, so spend the wait: buying works from here.'
        : shopOk
          ? suggestion !== null
            ? this.openingShopUp
              ? openingShopLine(
                  (['Q', 'W', 'E'] as const).some((k) => effectiveRank(u, k) > 0),
                  this.stepsInput !== 'mouse',
                )
              : 'The glowing item suits your champion: Buy, or double-click an item.'
            : 'Click an item to inspect it; Buy or double-click to purchase.'
          : 'Browse anywhere; buying needs your fountain.';
      this.shopGoldText.textContent = `${Math.floor(u.gold)}g`;
      for (const item of [...ITEM_LIST, ...CONSUMABLE_LIST]) {
        const btn = this.itemButtons.get(item.id);
        if (btn) {
          const cost = effectiveItemCost(item.id, u.items);
          const full = item.drink !== undefined && !mayCarryDraught(u.items);
          btn.classList.toggle('cant', !shopOk || u.gold < cost || full);
          btn.classList.toggle('sel', item.id === this.shopSelected);
          btn.classList.toggle('suggested', item.id === suggestion);
        }
        const badge = this.ownBadges.get(item.id);
        if (badge) {
          const owned = u.items.filter((x) => x === item.id).length;
          badge.style.display = owned > 0 ? 'block' : 'none';
          badge.textContent = `x${owned}`;
        }
      }
      // The detail pane re-renders only when something it shows changed,
      // so hover and click states are not wiped 20 times a second.
      const sig = [
        this.shopSelected ?? '',
        shopOk ? 1 : 0,
        this.shopSelected ? effectiveItemCost(this.shopSelected, u.items) : 0,
        this.shopSelected && u.gold >= effectiveItemCost(this.shopSelected, u.items) ? 1 : 0,
        u.items.join(','),
      ].join('|');
      if (sig !== this.lastDetailSig) {
        this.lastDetailSig = sig;
        this.renderShopDetail(u);
      }
    }

    // The attacked target's frame: identity refreshed on target change,
    // health every tick; hidden when the target dies or leaves sight.
    const target = this.targetId !== null ? this.world.units.get(this.targetId) : undefined;
    const showTarget =
      target !== undefined && !target.dead && this.world.isVisible(this.selfTeam, target.id);
    this.targetFrame.classList.toggle('open', showTarget);
    if (lanes && !this.fray) this.placeCards(u, performance.now());
    if (showTarget && target) {
      const key = `${target.id}|${target.level}|${target.aspect}|${target.ascendant}|${target.skin}`;
      if (this.targetKey !== key) {
        this.targetKey = key;
        const allied = target.team === this.selfTeam;
        if (target.kind === 'champion' && target.championId) {
          const tint = TEAM_TINT[this.look(target.team)];
          this.targetPortrait.src = championPortraitUrl(target.championId, target.skin, tint);
          const row = this.world.scoreboard().find((r) => r.unitId === target.id);
          this.targetName.textContent = `${row?.name ?? target.championId} (Lv ${target.level})`;
          this.targetName.style.color = TEAM_TEXT_COLORS[this.look(target.team)] ?? '#f5a3a3';
          this.targetFrame.style.setProperty('--target-fill', allied ? '#59a6ed' : '#e0574a');
        } else {
          const badge = targetBadge(target, allied);
          this.targetPortrait.src = badge.image;
          this.targetName.textContent = badge.label;
          this.targetName.style.color = badge.color;
          this.targetFrame.style.setProperty('--target-fill', badge.color);
        }
      }
      this.targetHealth.update(target, this.world.time);
    } else {
      this.targetHealth.update(null, this.world.time);
      this.targetKey = '';
    }

    // The always-on score widgets: the team totals at the top, the personal
    // line at the right. One scoreboard read feeds both.
    const scoreRows = this.world.scoreboard();
    this.teamScore.update(
      scoreRows,
      this.world.time,
      !this.planet && (this.nudgeBlocked() || document.hidden),
    );
    this.allies?.update(scoreRows, this.world.units, this.world.time);
    const selfRow = scoreRows.find((r) => r.unitId === this.selfId);
    if (selfRow) {
      // Defensive ?? 0: an older server may send rows without these fields.
      setText(this.kdaText, `${selfRow.kills} / ${selfRow.deaths} / ${selfRow.assists ?? 0}`);
      setText(this.kdaCs, `CS ${selfRow.cs ?? 0}`);
    }

    if (this.score.classList.contains('open')) {
      for (const team of [0, 1] as const) {
        renderScoreboardTeam(this.scoreTeams[team], scoreRows, team, this.selfId);
      }
    }

    if (this.fray) {
      this.fray.update();
      const left = u.respawnAt - this.world.time;
      const wait = pauseWaitLine(this.royaleVariant, u.dead, this.fray.resultShown(), left);
      if (wait !== null) setText(this.pauseWait, wait);
      setHidden(this.pauseWait, wait === null);
      this.syncOverlay();
      return;
    }
    if (this.royale) {
      // The battle royale's own wash (ui/royale_hud.ts), gone once its end
      // screen stands; and its own end screen, from the server's result.
      this.royale.update(this.nudgeBlocked());
      const time = this.world.time;
      const inPlay = this.world.royaleView?.()?.st === 'play';
      // A life begun: the last death's recap is done with, or the next
      // wash would open on it until its own note comes.
      if (this.royaleLife.step(time, inPlay, u.dead, selfRow)) this.deathRecap = '';
      this.royaleSeen.note(this.world.units.values(), this.selfId, time);
      const dead = u.dead && !this.royale.resultShown();
      this.deathOverlay.classList.toggle('open', dead);
      if (dead) {
        const words = this.royale.deathWords(u, this.royaleLife.firstFall());
        if (this.deathTitle.textContent !== words.title) this.deathTitle.textContent = words.title;
        setText(this.deathSub, this.deathRecap ? `${this.deathRecap} · ${words.sub}` : words.sub);
      }
      // And the pause menu, opened over the fall, says it comes back.
      const left = u.respawnAt - time;
      const wait = pauseWaitLine(this.royaleVariant, u.dead, this.royale.resultShown(), left);
      if (wait !== null) setText(this.pauseWait, wait);
      if (this.pauseWait.hidden !== (wait === null)) this.pauseWait.hidden = wait === null;
      // Respawn only: what the life that just ended held.
      const life = dead && this.royaleVariant === 'respawn' ? this.royaleLife.line(selfRow) : null;
      if (life !== null) setText(this.deathLife, life);
      if (this.deathLife.hidden !== (life === null)) this.deathLife.hidden = life === null;
      // And where the goal across matches stands (ui/royale_goal_lines.ts),
      // in a Respawn match that scores, as the end card shows it.
      if (this.deathGoal) {
        const respawn = this.royaleVariant === 'respawn';
        const goal = dead && respawn && this.scores() ? this.royaleGoal : null;
        if (goal) this.deathGoal.draw(goalLine(goal.total()));
        if (this.deathGoal.root.hidden !== !goal) this.deathGoal.root.hidden = !goal;
      }
      const view = this.world.royaleView?.() ?? null;
      // And who carries the Burr of it: the next life's target.
      const offer = dead ? this.royale.returnOffer(this.royaleLife.firstFall()) : null;
      this.returnTarget = offer?.id ?? null;
      if (this.returnButton.hidden !== !offer) this.returnButton.hidden = !offer;
      if (offer) {
        const chosen = offer.phase === 'sent' || offer.phase === 'set';
        const disabled = offer.phase !== 'ready';
        if (this.returnButton.disabled !== disabled) this.returnButton.disabled = disabled;
        this.returnButton.classList.toggle('chosen', chosen);
        const name = this.world.seat?.(offer.id)?.name ?? 'your rival';
        setText(
          this.returnName,
          chosen
            ? offer.phase === 'set'
              ? 'Return point set'
              : 'Return point sent'
            : `Return toward ${name}`,
        );
        setText(
          this.returnReward,
          offer.down
            ? `Rival down · 2× bonus lasts ${offer.seconds}s`
            : `Take them down for 2× score · ${offer.seconds}s`,
        );
      }
      const burr =
        dead && !offer
          ? burrWashLine(view, time, (id) => this.world.seat?.(id)?.name ?? null)
          : null;
      if (burr !== null) setText(this.deathBurr, burr);
      if (this.deathBurr.hidden !== (burr === null)) this.deathBurr.hidden = burr === null;
      // The wait's globe: the lines up top, and what a tap on it does.
      const first = this.seatFalls.firstFall(u.id, u.dead);
      const globe = dead && view !== null && returnGlobeOn(view, u, time, first);
      this.deathOverlay.classList.toggle('returning', globe);
      this.rootEl.classList.toggle('wait-globe', globe);
      const hint = globe ? returnHint(this.coarsePointer, view?.bk !== undefined) : null;
      if (hint !== null) setText(this.deathHint, hint);
      if (this.deathHint.hidden !== (hint === null)) this.deathHint.hidden = hint === null;
      this.syncOverlay();
      return;
    }
    this.deathOverlay.classList.toggle('open', u.dead);
    // A 5v5 fall's wait (ui/five_wait.ts): when the champion stands at its
    // fountain again, in the wash and in the pause menu opened over it,
    // and, with the gold for the suggested item, to shop meanwhile.
    const fiveBack =
      u.dead && this.world.winner === null ? fiveBackLine(u.respawnAt - this.world.time) : null;
    if (fiveBack !== null) {
      setText(this.deathSub, this.deathRecap ? `${this.deathRecap} · ${fiveBack}` : fiveBack);
      setText(this.pauseWait, fiveBack);
    }
    if (this.pauseWait.hidden !== (fiveBack === null)) this.pauseWait.hidden = fiveBack === null;
    const suggestion = u.dead ? suggestedItem(u.championId, u.items) : null;
    const shopLine =
      suggestion === null
        ? null
        : fiveShopLine(
            {
              shops: seatShops(this.guideMode),
              afford: u.gold >= effectiveItemCost(suggestion, u.items),
              shopOpen: this.shop.classList.contains('open'),
              guideOff: this.steps.off,
            },
            this.stepsInput,
          );
    if (shopLine !== null) setText(this.deathHint, shopLine);
    if (this.deathHint.hidden !== (shopLine === null)) this.deathHint.hidden = shopLine === null;

    const winner = this.world.winner;
    this.endOverlay.classList.toggle('open', winner !== null);
    this.syncOverlay();
    if (winner !== null && !this.endPlayed) {
      this.endPlayed = true;
      playSfx(winner === this.selfTeam ? 'victory' : 'defeat');
      announceVoice(winner === this.selfTeam ? 'victory' : 'defeat', true);
      this.endTitle.textContent = winner === this.selfTeam ? 'VICTORY' : 'DEFEAT';
      this.endHead.classList.toggle('won', winner === this.selfTeam);
      this.endTitle.style.color = winner === this.selfTeam ? '#ffe19c' : '#ff9385';
      const total = Math.max(0, Math.floor(this.world.time));
      this.endSub.textContent = `Match time ${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
      // The same scoreboard the match was played with: same columns, same
      // builds, same layout, so the summary is the table you already know
      // rather than a thinner second one.
      this.endStats.textContent = '';
      const rows = this.world.scoreboard();
      const me = rows.find((row) => row.unitId === this.selfId);
      if (me && this.guideMode === 'play') {
        const honors = matchHonors(
          rows,
          me,
          winner === this.selfTeam,
          'classic',
          this.mode === 'online' && this.scores(),
        );
        this.endHead.prepend(resultHero(me.championId, u.skin, winner === this.selfTeam));
        this.endHead.querySelector('.end-lines')?.before(honors);
        // Only a match the server ran counts for the earned skin.
        if (this.mode === 'online')
          honors.after(
            skinRewardBar({ championId: me.championId, onPlayNow: () => this.playAgain() }),
          );
      }
      // The place the match left the player on the ladder, when it scored.
      if (this.scores()) this.endLadder.refresh();
      for (const t of [0, 1] as const) {
        const box = document.createElement('div');
        box.className = `hud-score-team ${teamClass(t, this.selfTeam)}`;
        const h = document.createElement('h4');
        h.textContent = t === winner ? `Team ${t + 1} (winner)` : `Team ${t + 1}`;
        box.appendChild(h);
        const body = document.createElement('div');
        renderScoreboardTeam(body, rows, t, this.selfId);
        box.appendChild(body);
        this.endStats.appendChild(box);
      }
    }
  }
}
