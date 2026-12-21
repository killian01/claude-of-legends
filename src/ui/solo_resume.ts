import { validSoloKey } from '../game/solo_invite';
import type { SoloResume } from '../net/progress';
import { CHAMPION_LIST } from '../sim/content/champions';
import { splitName } from './landing_champions';
import { el } from './menu';

// Keep the ticket in this page's closure. A new offer gets a new button so
// a press that started on a previous reservation cannot claim another seat.
export function soloResumeButton(resume: (seat: SoloResume) => void, invited = false) {
  const root = el('div', 'solo-resume');
  root.hidden = true;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let current: HTMLButtonElement | undefined;
  let expires = 0;

  function clear(): void {
    clearTimeout(timer);
    current = undefined;
    root.hidden = true;
    root.replaceChildren();
  }

  function stop(): void {
    stopped = true;
    clear();
  }

  function dismissInvite(): void {
    invited = false;
    if (Date.now() >= expires) clear();
    else if (current) root.hidden = false;
  }

  function update(seat: SoloResume | undefined, requestedAt: number): void {
    if (stopped) return;
    clear();
    if (!seat) return;
    const { ticket, championId, remainingMs } = seat;
    const champion = CHAMPION_LIST.find((c) => c.id === championId);
    if (
      !champion ||
      !validSoloKey(ticket) ||
      !Number.isInteger(remainingMs) ||
      remainingMs <= 0 ||
      remainingMs > 60_000
    )
      return;

    // Charge the entire round trip against the server's remaining grace.
    expires = requestedAt + remainingMs;
    const left = expires - Date.now();
    if (!(left > 0 && left <= remainingMs)) return;
    const button = el('button', 'menu-btn', `Resume Solo · ${splitName(champion.name).name}`);
    button.type = 'button';
    button.title = 'Return to your Solo Respawn match';
    button.onclick = () => {
      if (current !== button || invited) return;
      // The timer may have been suspended while the tab was in the background.
      const now = Date.now();
      if (now < requestedAt || now >= expires) return clear();
      stop();
      resume({ ticket, championId, remainingMs: expires - now });
    };
    current = button;
    root.hidden = invited;
    root.append(button);
    timer = setTimeout(clear, left);
  }

  return { root, update, dismissInvite, stop };
}
