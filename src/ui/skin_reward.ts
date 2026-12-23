// The end of a match, for the champion just played: the earned skin's count
// filling, and the moment the match earned it, large, the champion wearing
// it, with "Play it now".

import { appNav } from '../game/nav';
import { wearNext } from '../game/wear_next';
import { fetchProgress } from '../net/progress';
import { CHAMPIONS } from '../sim/content/champions';
import { earnedSkinIndex, SKINS } from '../sim/content/skins';
import { freshStep, type SkinReward, skinReward, takedownWords } from './earned_pick';
import { resultHero } from './result_hero';
import './skin_reward.css';

export interface SkinRewardOptions {
  championId: string;
  // Starts the next match; "Play it now" asks for it in the new skin.
  onPlayNow: () => void;
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = '') {
  const e = document.createElement(tag);
  e.className = cls;
  e.textContent = text;
  return e;
}

const hex = (color: number): string => `#${color.toString(16).padStart(6, '0')}`;

// The match's count may reach the store a moment after the end screen.
const AGAIN_MS = 1800;
// A match's moment is shown once, however often its end screen is drawn.
let celebrated = 0;

async function readReward(championId: string): Promise<SkinReward | null> {
  let progress = await fetchProgress();
  if (progress && !freshStep(progress, championId, Date.now())) {
    await new Promise((resolve) => setTimeout(resolve, AGAIN_MS));
    progress = (await fetchProgress()) ?? progress;
  }
  return progress ? skinReward(progress, championId, Date.now()) : null;
}

function paintColors(el: HTMLElement, championId: string, index: number): void {
  const look = SKINS[championId]?.[index]?.earned;
  if (!look) return;
  el.style.setProperty('--skin-deep', hex(look.spell[0]));
  el.style.setProperty('--skin-main', hex(look.spell[1]));
  el.style.setProperty('--skin-light', hex(look.spell[2]));
}

export function skinRewardBar(options: SkinRewardOptions): HTMLElement {
  const host = make('div', 'skin-reward');
  host.hidden = true;
  if (earnedSkinIndex(options.championId) < 0) return host;
  void readReward(options.championId).then((reward) => {
    if (!reward) return;
    paintColors(host, options.championId, reward.index);
    const head = make('div', 'skin-reward-head');
    const count = make(
      'span',
      'skin-reward-count',
      takedownWords({
        takedowns: reward.to,
        goal: reward.goal,
        per: reward.per,
      }),
    );
    head.append(make('b', '', reward.name), count);
    const track = make('div', 'skin-reward-track');
    const fill = make('i', '');
    fill.style.width = `${(100 * reward.from) / reward.goal}%`;
    track.appendChild(fill);
    host.replaceChildren(head, track);
    host.classList.toggle('earned', reward.unlocked);
    host.hidden = false;
    // Laid out at the old count first, so the bar is seen to fill.
    setTimeout(() => {
      fill.style.width = `${(100 * reward.to) / reward.goal}%`;
    }, 350);
    if (reward.unlocked && celebrated !== reward.stamp) {
      celebrated = reward.stamp;
      setTimeout(() => {
        if (host.isConnected) showSkinEarned(reward, options);
      }, 1600);
    }
  });
  return host;
}

export function showSkinEarned(
  reward: Pick<SkinReward, 'index' | 'name'>,
  options: SkinRewardOptions,
): () => void {
  const champion = CHAMPIONS[options.championId]?.name.split(',')[0] ?? options.championId;
  const root = make('div', 'skin-earned');
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', `${reward.name} earned`);
  paintColors(root, options.championId, reward.index);
  const hero = resultHero(options.championId, reward.index, true);
  const words = make('div', 'skin-earned-words');
  const play = make('button', 'skin-earned-play', 'Play it now');
  play.type = 'button';
  const later = make('button', 'skin-earned-later', 'Later');
  later.type = 'button';
  words.append(
    make('small', '', 'New skin'),
    make('h2', '', reward.name),
    make('p', '', `${champion} is yours in ${reward.name}.`),
    play,
    later,
  );
  root.append(hero, words);
  let open = true;
  const remove = (): void => {
    if (!open) return;
    open = false;
    window.removeEventListener('keydown', onKey, true);
    root.remove();
  };
  const frame = appNav().push('skin-earned', remove);
  const close = (): void => {
    if (!open) return;
    remove();
    frame.closed();
  };
  // Escape closes this before the end screen or the pause menu hears it.
  function onKey(e: KeyboardEvent): void {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    close();
  }
  window.addEventListener('keydown', onKey, true);
  later.addEventListener('click', close);
  play.addEventListener('click', () => {
    wearNext(options.championId, reward.index);
    close();
    options.onPlayNow();
  });
  document.body.appendChild(root);
  play.focus();
  return close;
}
