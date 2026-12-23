// The battle royale's quick pick (ADR 0031): one card over the painted
// backdrop, the crew size (Solo, Trios, Fives; ADR 0034) at the right of
// its head, the champions of the roster in two rows on the left, the one chosen on
// the right with its skins and the two sigils, Random, and the big Play.
// The crew stands in the head, not the rail: in the rail it pushed Random
// and Back off a phone held sideways (the review, 2026-10-13).
// No lanes, no bans, no clock, and nothing taken: duplicates are allowed.
// It opens on the pick last played (ui/royale_pick_rules.ts decides, the
// host remembers it); Back, Escape or the browser's Back leave it with no
// pick. The champion select's own pieces (ui/menu.ts) dress it, so the two
// read as one game.

import { getSettings } from '../game/settings';
import { lastSoloScore } from '../game/solo_score';
import { SETTINGS_EVENT } from '../game/ui_scale';
import type { Progress } from '../net/progress';
import type { SoloRoom } from '../net/royale_wire';
import { PRISM_GOAL, soloCrests } from '../net/solo_crests';
import { preloadChampionAssets } from '../render/champions';
import type { FrayGame } from '../sim/content/bouts/games';
import { CHAMPION_LIST } from '../sim/content/champions';
import { SIGIL_LIST } from '../sim/content/sigils';
import type { RoyaleVariant } from '../sim/royale/types';
import { ROLE_COLORS, setPortrait } from './champion_art';
import { nextPlay, pickGoal } from './champion_goal';
import { describeSigil } from './describe';
import { skinToPlay } from './earned_pick';
import { showPickRanks } from './match_honors';
import { el, screen } from './menu';
import { championComboStep } from './opening_duel';
import { pickPreview } from './pick_preview';
import { planetEmblem } from './planet_emblem';
import { CREW_CHOICES, crewChoice, ROYALE_LABEL, royaleMode } from './royale_modes';
import {
  guardHint,
  pickChampion,
  pickColumns,
  pickReady,
  type RoyalePick,
  randomChampion,
  toggleSigil,
  withChampion,
  withCrew,
} from './royale_pick_rules';
import { paintSkinRow } from './skin_row';
import { soloRoom } from './solo_room';
import { attachTooltip, hideTooltip } from './tooltips';

const CSS = `
.menu-card.br-pick { width: min(1160px, 96vw); max-height: 96vh; padding: 20px 24px 22px;
  display: flex; flex-direction: column; }
.br-pick-head { display: flex; align-items: center; gap: 14px; margin: 0 0 14px; }
.br-pick-head .planet-emblem { --planet: 46px; }
.br-pick-head small { display: block; font-size: 10.5px; font-weight: 800; letter-spacing: 1.6px;
  text-transform: uppercase; color: #c9a84a; }
.br-pick-head .menu-title { margin: 1px 0 2px; }
.br-pick-head p { margin: 0; font-size: 12.5px; line-height: 1.45; color: #a9b9cf; max-width: 70ch; }
.br-pick-head p.fray { font-size: 17px; font-weight: 700; color: #fff; }
.br-pick-body { display: flex; gap: 20px; align-items: stretch; min-height: 0; flex: 1; }
.br-pick-grid { flex: 1; min-width: 0; display: grid;
  grid-template-columns: repeat(var(--br-cols, 6), minmax(0, 1fr));
  gap: 10px; align-content: start; }
.br-pick-grid .menu-champ { aspect-ratio: 3 / 4; }
.br-pick-grid .menu-champ-name { font-size: clamp(12px, 1.2vw, 15px); }
/* Keep the roster beside the selected champion when the three columns fit.
   Small screens switch between the roster and the model. */
.br-pick-body .pick-stage { max-height: min(390px,44vh); }
.br-pick-body:has(.pick-preview:not([hidden])) .br-pick-blurb { display: none; }
@media (min-width:1101px) and (min-height:570px) {
  .menu-card.br-pick:has(.pick-preview:not([hidden])) { width: min(1380px,96vw); }
  .br-pick-body:has(.pick-preview:not([hidden])) { height: min(680px, calc(96vh - 144px)); flex: none; gap: 16px; }
  .br-pick-body:has(.pick-preview:not([hidden])) .br-pick-grid {
    grid-template-columns: repeat(4, minmax(0,1fr)); gap: 8px; padding: 4px;
    overflow-y: auto; scrollbar-width: thin;
  }
  .br-pick-body:has(.pick-preview:not([hidden])) .br-pick-side { overflow-y: auto; }
  .br-pick-body .pick-preview { flex-basis: clamp(310px,29vw,420px); }
  .br-pick-body .pick-stage { max-height: none; }
}
@media (max-width:1100px), (max-height:569px) {
  .br-pick-body:has(.pick-preview:not([hidden])) .br-pick-grid { display: none; }
  .br-pick-body .pick-preview { flex: 1 1 auto; }
}
@media (orientation:landscape) and (max-height:500px) {
  .br-pick-body .pick-preview { flex: 1 1 0; }
  .br-pick-body .pick-stage { max-height: none; }
}
.br-pick-side { position: relative; width: 290px; flex: none; display: flex; flex-direction: column; min-height: 0; }
/* Beside Dain's name, or beside Skin when the portrait preview hides the name. */
.br-pick-guard { position: absolute; top: 3px; right: 0; font-size: 12px; font-weight: 600; color: #ffe7a7; }
.br-pick-name { font-family: Cinzel, Georgia, serif; font-size: 22px; font-weight: 700;
  letter-spacing: 1.6px; color: #f0dca0; text-transform: uppercase; line-height: 1.1; }
.br-pick-role { font-size: 11px; font-weight: 800; letter-spacing: 1px; margin-top: 2px; }
.br-pick-role .personal { color: #ffe7a7; letter-spacing: 0; font-weight: 600; }
.br-pick-blurb { font-size: 12px; line-height: 1.45; color: #a9b9cf; margin: 6px 0 2px; }
.br-pick-side .menu-sigils { flex-wrap: wrap; }
.br-pick-head { flex-wrap: wrap; }
.br-pick-words { flex: 1 1 200px; min-width: 0; }
.br-pick-crew { margin-left: auto; width: 290px; flex: none; }
.br-pick-crews { display: flex; gap: 6px; margin: 3px 0 0; }
.br-pick-crews .menu-sigil { flex: 1 1 0; min-width: 44px; margin: 0; }
/* Keep the play rail intact, including on a phone held sideways. */
.br-pick-invite { flex: 0 1 108px; min-height: 36px; border: 1px solid #477d87;
  border-radius: 6px; background: #10232c; color: #b6f3eb; padding: 3px;
  font-size: 12px; font-weight: 600; cursor: pointer; }
.br-pick-invite:hover:enabled { border-color: #b6f3eb; }
.br-pick-invite:disabled { opacity: .5; cursor: default; }
.br-pick-crew-line { font-size: 11.5px; line-height: 1.4; color: #a9b9cf; margin: 3px 0 0; }
.br-pick-side .menu-sigil { flex: 1 1 40%; }
.br-pick-actions { margin-top: auto; padding-top: 10px; display: flex; flex-direction: column; gap: 0; }
.br-pick-actions .menu-btn { min-height: 44px; }
.br-pick-play.menu-btn.primary { padding: 14px 10px; font-size: 16px; letter-spacing: 1.4px;
  text-transform: uppercase; }
.br-pick-row { display: flex; gap: 8px; }
.br-pick-row .menu-btn { flex: 1; }
/* A short window: the head's line and the crew's go, so Random and Back
   stay on the card. */
@media (max-height: 620px) {
  .br-pick-head { margin: 0 0 8px; }
  .br-pick-head p:not(.fray), .br-pick-crew-line { display: none; }
}
@media (max-width: 900px) {
  .br-pick-body { flex-direction: column; }
  .br-pick-side { width: 100%; }
  .br-pick-grid { gap: 6px; }
}
@media (max-width: 560px) {
  .br-pick-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .br-pick-crew { width: 100%; margin-left: 0; }
}
/* Portrait phones need the actions and sigils within reach below the model. */
@media (max-width:900px) and (orientation:portrait) {
  .menu-card.br-pick:has(.pick-preview:not([hidden])) { padding: 10px 12px; }
  .br-pick:has(.pick-preview:not([hidden])) .br-pick-head { gap:8px; margin-bottom:8px; }
  .br-pick:has(.pick-preview:not([hidden])) :is(.br-pick-head p:not(.fray),.br-pick-crew-line,.br-pick-name,.br-pick-role) { display:none; }
  .br-pick-body:has(.pick-preview:not([hidden])) { gap:4px; flex:none; }
  .br-pick-body .pick-preview { flex:none; }
  .br-pick-side .menu-label { margin: 4px 0 2px; }
  .br-pick-side :is(.menu-skins,.menu-sigils) { margin:2px 0; }
  .br-pick-actions { flex-direction:row; gap:8px; padding-top:8px; position:sticky; bottom:0; background:#080e18; }
  .br-pick-actions .menu-btn { padding:8px; margin:0; font-size:13px; }
  .br-pick-actions .br-pick-play { flex: 1; }
  .br-pick-row { flex: 1.65; }
  .br-pick-invite { min-height: 44px; }
}
/* A phone held sideways (844x390): the head is one line, the cards sit
   in two rows on the left, the rail beside them with Play pinned
   to its foot, nothing to scroll for. */
@media (orientation: landscape) and (max-height: 500px) {
  .menu-card.br-pick { height: 96vh; padding: 8px 12px 10px; overflow: hidden; }
  .br-pick-head { margin: 0 0 6px; gap: 10px; }
  .br-pick-head .planet-emblem { --planet: 26px; }
  .br-pick-head .menu-title { font-size: 16px; margin: 0; }
  .br-pick-head small, .br-pick-head p:not(.fray) { display: none; }
  .br-pick-words:has(.fray) { display: flex; align-items: baseline; gap: 14px; }
  .br-pick-head p.fray { font-size: 14px; }
  .br-pick-body { flex-direction: row; gap: 10px; }
  .br-pick-grid { gap: 5px; }
  .br-pick-grid .menu-champ { aspect-ratio: auto; height: calc((96vh - 66px) / 2); }
  .br-pick-grid .menu-champ-body { padding: 14px 5px 4px; }
  .br-pick-grid .menu-champ-name { font-size: 11px; }
  .br-pick-grid .menu-champ-role { font-size: 9px; }
  .br-pick-grid .menu-champ-blurb { display: none; }
  .br-pick-side { width: 236px; overflow-y: auto; }
  .br-pick-name { font-size: 15px; }
  .br-pick-blurb { display: none; }
  .br-pick-side .menu-label { margin: 4px 0 2px; }
  .br-pick-side .menu-skins, .br-pick-side .menu-sigils { margin: 2px 0 2px; gap: 4px; }
  .br-pick-side .menu-skin { padding: 3px 7px 3px 22px; font-size: 10px; }
  .br-pick-side .menu-skin-hint { font-size: 10px; }
  .br-pick-side .menu-sigil { padding: 4px 2px; font-size: 10px; min-height: 26px; }
  .br-pick-crew { width: 236px; }
  .br-pick-crew small, .br-pick-crew-line { display: none; }
  .br-pick-crews { margin: 0; gap: 4px; }
  .br-pick-crews .menu-sigil { padding: 3px 2px; font-size: 10px; min-height: 24px; }
  .br-pick-invite { flex-basis: 92px; min-height: 32px; font-size: 11px; }
  .br-pick-actions { padding-top: 4px; position: sticky; bottom: 0; background: #080e18; }
  .br-pick-actions .menu-btn { margin-top: 4px; padding: 6px; font-size: 12px; }
  .br-pick-play.menu-btn.primary { padding: 8px 6px; font-size: 14px; }
}
`;

let cssInstalled = false;
function ensureCss(): void {
  if (cssInstalled) return;
  cssInstalled = true;
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
}

export interface RoyalePickOptions {
  variant: RoyaleVariant;
  initial: RoyalePick;
  onPlay: (pick: RoyalePick, inviteFriend?: boolean) => void;
  onBack: () => void;
  // A Thornfray's game (docs/design/thornfray.md): its title and its line,
  // nothing more, and no Crew row.
  fray?: FrayGame;
  invited?: boolean;
}

export interface RoyalePickController {
  remove(): void;
}

// The tint the portraits are drawn on: nobody's team, the card's gold.
const TINT = 0x6b5a2e;

export function showRoyalePick(
  container: HTMLElement,
  opts: RoyalePickOptions,
): RoyalePickController {
  ensureCss();
  // The models download while the person picks, as at champion select.
  preloadChampionAssets();
  const { root, card } = screen(container);
  card.classList.add('br-pick');
  let pick: RoyalePick = { ...opts.initial, sigils: [...opts.initial.sigils] };
  let sigils: string[] = [...pick.sigils];
  // The last skin picked that can be worn: what Play asks for while a locked
  // one is on the turning body (src/ui/earned_pick.ts).
  let worn = { championId: pick.championId, skin: pick.skin };

  const mode = royaleMode(opts.variant);
  const head = el('div', 'br-pick-head');
  const words = el('div', 'br-pick-words');
  const heading = opts.invited ? 'Friend invite · Public Solo' : ROYALE_LABEL;
  const label = el('small', 'br-pick-label', heading);
  if (!opts.fray) words.append(label);
  words.append(
    el('h1', 'menu-title', opts.fray?.title ?? mode.title),
    el(
      'p',
      opts.fray ? 'fray' : '',
      opts.invited
        ? 'Join as opponents. Choose Duel via invite when available. Both must agree.'
        : (opts.fray?.line ?? mode.line),
    ),
  );
  head.append(planetEmblem(opts.fray?.id ?? opts.variant), words);

  const grid = el('div', 'br-pick-grid');
  grid.style.setProperty('--br-cols', String(pickColumns(CHAMPION_LIST.length)));
  const cards = new Map<string, HTMLButtonElement>();
  for (const c of CHAMPION_LIST) {
    const btn = el('button', 'menu-champ') as HTMLButtonElement;
    btn.type = 'button';
    btn.dataset.champion = c.id;
    const portrait = el('img', 'menu-champ-portrait');
    portrait.alt = '';
    setPortrait(portrait, c.id, TINT);
    const body = el('div', 'menu-champ-body');
    const role = el('div', 'menu-champ-role', c.role);
    role.style.color = ROLE_COLORS[c.role] ?? '#c9d8ae';
    body.append(el('div', 'menu-champ-name', c.name.split(',')[0] ?? c.name), role);
    btn.append(portrait, body);
    btn.addEventListener('click', () => {
      selectChampion(c.id);
    });
    cards.set(c.id, btn);
    grid.appendChild(btn);
  }

  let progress: Progress | null = null;
  const preview = pickPreview(0xb8963f);
  function showModel() {
    const c = pickChampion(pick);
    if (c) preview.show(c, pick.skin, cards.get(c.id)?.querySelector('img')?.src);
    showGoal();
  }
  function selectChampion(id: string) {
    pick = withChampion(pick, id);
    render();
    showModel();
  }
  const side = el('div', 'br-pick-side');
  const name = el('div', 'br-pick-name');
  const guard = el('div', 'br-pick-guard');
  guard.setAttribute('aria-live', 'polite');
  const roleLine = el('div', 'br-pick-role');
  const personal = el('span', 'personal');
  const blurb = el('div', 'br-pick-blurb');
  const crewRow = el('div', 'br-pick-crews');
  const crewLine = el('div', 'br-pick-crew-line');
  const crewButtons = new Map<number, HTMLButtonElement>();
  for (const c of CREW_CHOICES) {
    const btn = el('button', 'menu-sigil', c.title) as HTMLButtonElement;
    btn.type = 'button';
    btn.dataset.crew = String(c.crew);
    btn.addEventListener('click', () => {
      const previous = pickChampion(pick);
      pick = withCrew(pick, c.crew);
      render();
      if (!preview.panel.hidden && previous !== pickChampion(pick)) showModel();
    });
    crewButtons.set(c.crew, btn);
    crewRow.appendChild(btn);
  }
  const invite =
    opts.variant === 'respawn' && !opts.fray && !opts.invited
      ? el('button', 'br-pick-invite', 'Invite a friend')
      : null;
  if (invite) {
    invite.type = 'button';
    invite.title = 'Share a link before you start. Play as opponents in public Solo Respawn.';
    crewRow.append(invite);
  }
  const crewBox = el('div', 'br-pick-crew');
  crewBox.append(el('small', '', 'Crew'), crewRow, crewLine);
  if (!opts.fray && !opts.invited) head.appendChild(crewBox);
  const skinRow = el('div', 'menu-skins');
  const sigilRow = el('div', 'menu-sigils');
  const sigilButtons = new Map<string, HTMLButtonElement>();
  for (const s of SIGIL_LIST) {
    const btn = el('button', 'menu-sigil', s.name) as HTMLButtonElement;
    btn.type = 'button';
    attachTooltip(btn, () => describeSigil(s));
    btn.addEventListener('click', () => {
      sigils = toggleSigil(sigils, s.id);
      render();
    });
    sigilButtons.set(s.id, btn);
    sigilRow.appendChild(btn);
  }
  const random = el('button', 'menu-btn', 'Random') as HTMLButtonElement;
  random.type = 'button';
  random.addEventListener('click', () => {
    const ids = CHAMPION_LIST.map((c) => c.id);
    selectChampion(randomChampion(ids, pick.championId, Math.random()));
  });
  const back = el('button', 'menu-btn', 'Back') as HTMLButtonElement;
  back.type = 'button';
  const play = el(
    'button',
    'menu-btn primary br-pick-play',
    opts.invited ? 'Join friend' : 'Play',
  ) as HTMLButtonElement;
  play.type = 'button';
  const row = el('div', 'br-pick-row');
  row.append(random, back);
  const actions = el('div', 'br-pick-actions');
  actions.append(play, row);
  side.append(
    name,
    guard,
    roleLine,
    blurb,
    el('div', 'menu-label', 'Skin'),
    skinRow,
    el('div', 'menu-label', 'Sigils, two'),
    sigilRow,
    actions,
  );

  const body = el('div', 'br-pick-body');
  body.append(grid, preview.panel, side);
  card.append(head, body);

  function showGoal(): void {
    if (opts.fray) {
      blurb.textContent = pickChampion(pick)?.blurb ?? '';
      preview.intro('', blurb.textContent);
      return;
    }
    const mode = opts.variant;
    const solo = mode === 'respawn' && !pick.crew;
    const last = solo ? lastSoloScore(pick.championId) : null;
    const settings = getSettings();
    const combo =
      solo &&
      !settings.stepsOff &&
      settings.royaleStepsDone.includes(championComboStep(pick.championId));
    const { goal, play } = pickGoal(progress, pick.championId, mode, last, combo);
    const crests = soloCrests(progress);
    const earned = crests.includes(pick.championId);
    // Surface the next goal where a returning player can act on it.
    // Keep invite instructions and the mode label outside public Solo.
    const chasing = solo && !opts.invited && crests.length > 0 && crests.length < PRISM_GOAL;
    label.textContent = chasing ? `Prism · ${crests.length}/${PRISM_GOAL} champions` : heading;
    label.title = chasing ? 'Get a Solo takedown with another champion to earn their crest.' : '';
    // On a phone the model replaces the roster and hides the side label.
    // Keep its shield by the name, even while a spell replaces the Plan.
    preview.panel.dataset.soloCrest = String(earned);
    const plan = solo && earned ? [goal, 'Solo crest'].filter(Boolean).join(' · ') : goal;
    personal.textContent = plan ? ` · ${plan}` : '';
    personal.title = last === null ? '' : `Last Solo score on this browser: ${last}`;
    const def = pickChampion(pick);
    blurb.textContent =
      play ?? (solo && earned ? nextPlay(pick.championId) : null) ?? def?.blurb ?? '';
    preview.intro(plan, blurb.textContent);
  }

  function render(): void {
    const def = pickChampion(pick);
    for (const [id, b] of cards) b.classList.toggle('picked', id === pick.championId);
    name.textContent = def ? (def.name.split(',')[0] ?? def.name) : pick.championId;
    const hint = guardHint(def);
    if (guard.textContent !== hint) guard.textContent = hint;
    roleLine.textContent = def?.role ?? '';
    roleLine.style.color = def ? (ROLE_COLORS[def.role] ?? '#c9d8ae') : '';
    roleLine.append(personal);
    showGoal();
    paintSkinRow(skinRow, {
      championId: pick.championId,
      championName: name.textContent ?? pick.championId,
      shown: pick.skin,
      teamCss: '#b8963f',
      progress,
      onPick: (i, locked) => {
        pick = { ...pick, skin: i };
        if (!locked) worn = { championId: pick.championId, skin: i };
        render();
        showModel();
      },
    });
    for (const [id, b] of sigilButtons) b.classList.toggle('picked', sigils.includes(id));
    for (const [crew, b] of crewButtons) b.classList.toggle('picked', crew === (pick.crew ?? 1));
    crewLine.textContent = crewChoice(pick.crew).line;
    play.disabled = !pickReady(sigils);
    if (invite) {
      invite.hidden = !!pick.crew;
      invite.disabled = invite.hidden || play.disabled;
    }
  }
  render();

  let gone = false;
  window.addEventListener(SETTINGS_EVENT, showGoal);
  void showPickRanks(cards).then((loaded) => {
    if (gone || !loaded) return;
    progress = loaded;
    render();
  });
  const remove = (): void => {
    if (gone) return;
    gone = true;
    preview.dispose();
    hideTooltip();
    window.removeEventListener(SETTINGS_EVENT, showGoal);
    window.removeEventListener('keydown', onKey);
    root.remove();
  };
  const onKey = (e: KeyboardEvent): void => {
    // Enter on a focused card or spell activates that control, never Play.
    if (
      e.key === 'Enter' &&
      e.target instanceof HTMLElement &&
      e.target.closest('button, .pick-preview')
    )
      return;
    if (e.key === 'Escape' && !preview.panel.hidden) {
      e.preventDefault();
      preview.close();
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      opts.onBack();
    } else if (e.key === 'Enter' && !play.disabled) {
      e.preventDefault();
      play.click();
    }
  };
  window.addEventListener('keydown', onKey);
  back.addEventListener('click', () => opts.onBack());
  let submitted = false;
  function submit(friend: boolean): void {
    if (gone || submitted || !pickReady(sigils)) return;
    if (friend && (!invite || invite.disabled || document.hidden)) return;
    submitted = true;
    const fallback = worn.championId === pick.championId ? worn.skin : 0;
    // Unread progress leaves the answer to the server, which has it.
    const skin = progress ? skinToPlay(progress, pick.championId, pick.skin, fallback) : pick.skin;
    const choice: RoyalePick = { ...pick, skin, sigils: [sigils[0], sigils[1]] };
    if (friend) opts.onPlay(choice, true);
    else opts.onPlay(choice);
  }
  play.addEventListener('click', () => submit(false));
  invite?.addEventListener('click', () => submit(true));
  return { remove };
}

// The moment between Play and the planet: the server finds a battle royale
// that takes people, or starts one (ADR 0025's drop in), and the drop
// begins with the first snapshot. One card, the same dress, a way out.
const JOIN_CSS = `
.menu-card.br-join { width: min(440px, 92vw); text-align: center; }
.br-join .planet-emblem { --planet: 64px; margin: 2px auto 12px;
  animation: br-join-turn 6s linear infinite; }
@keyframes br-join-turn { to { transform: rotate(360deg); } }
.br-join .menu-progress i { width: 40%; animation: br-join-sweep 1.4s ease-in-out infinite alternate; }
@keyframes br-join-sweep { from { margin-left: 0; } to { margin-left: 60%; } }
.menu.br-join-over { z-index: 45; }
.br-room .menu-title { font-size: 21px; margin-bottom: 8px; }
.br-room p { font-size: 14px; line-height: 1.4; margin: 5px 0; }
.br-room .menu-sub { font-size: 13px; }
.br-room-time { color: #bbece7; font-size: 14px; font-variant-numeric: tabular-nums; }
.br-room .menu-input { margin-top: 6px; font-size: 16px; }
.br-join:has(.br-room) .menu-btn { min-height: 44px; }
.br-join:has(.br-room) .planet-emblem { animation: none; }
@media (max-height: 480px), (max-width: 370px) {
  .menu-card.br-join:has(.br-room) { max-height: 96vh; padding: 10px 14px; }
  .br-join:has(.br-room) .planet-emblem { display: none; }
  .br-room .menu-title { font-size: 17px; }
}
@media (prefers-reduced-motion: reduce) {
  .br-join .planet-emblem, .br-join .menu-progress i { animation: none; }
}
`;

let joinCssInstalled = false;

// The joining card, which can also stay over the match it found until the
// match's first frame is drawn (game/first_frame.ts).
export interface RoyaleJoiningController extends RoyalePickController {
  room(msg: SoloRoom, start: (ticket: number) => void): void;
  starting(): void;
  // The match is built under the card: the card rises over the match's
  // HUD, its pause menu and end screen included, until it is removed.
  overMatch(): void;
}

export function showRoyaleJoining(
  container: HTMLElement,
  variant: RoyaleVariant,
  onCancel: () => void,
  crew: 1 | 3 | 5 = 1,
): RoyaleJoiningController {
  if (!joinCssInstalled) {
    joinCssInstalled = true;
    const style = document.createElement('style');
    style.textContent = JOIN_CSS;
    document.head.appendChild(style);
  }
  const { root, card } = screen(container);
  card.classList.add('br-join');
  const bar = el('div', 'menu-progress');
  bar.appendChild(el('i', ''));
  const cancel = el('button', 'menu-btn', 'Cancel') as HTMLButtonElement;
  cancel.type = 'button';
  const title = el('h1', 'menu-title', royaleMode(variant).title);
  const line = el('p', 'menu-sub', joiningLine(crew));
  const body = el('div', 'br-join-body');
  body.append(title, line, bar);
  card.append(planetEmblem(variant), body, cancel);
  let room: ReturnType<typeof soloRoom> | undefined;
  let removed = false;
  let started = false;
  function remove(): void {
    if (removed) return;
    removed = true;
    room?.dispose();
    cancel.removeEventListener('click', leave);
    root.remove();
  }
  function leave(): void {
    remove();
    onCancel();
  }
  cancel.addEventListener('click', leave);
  return {
    room(msg, start) {
      if (removed || started || variant !== 'respawn' || crew !== 1) return;
      room ??= soloRoom(body);
      room.update(msg, start);
    },
    starting() {
      if (removed || started) return;
      started = true;
      if (room) {
        room.dispose();
        room = undefined;
        body.replaceChildren(title, line, bar);
      }
    },
    remove,
    overMatch: () => root.classList.add('br-join-over'),
  };
}

// What the joining card says while the server seats the person.
export function joiningLine(crew: 1 | 3 | 5): string {
  if (crew === 1) return 'Finding fifty seats on the planet, bots in the empty ones.';
  return `Finding you a crew of ${crew === 3 ? 'three' : 'five'}, bots in the empty seats.`;
}
