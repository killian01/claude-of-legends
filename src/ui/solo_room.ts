import { soloInviteUrl, validSoloKey } from '../game/solo_invite';
import type { SoloRoom } from '../net/royale_wire';
import { el } from './menu';
import { clockText } from './royale_text';

// Keep Cancel outside this panel. Every new offer owns its controls, so
// releasing a tap on a replaced link can never start the next match.
export function soloRoom(body: HTMLElement) {
  const panel = el('div', 'br-room');
  const title = el('h1', 'menu-title');
  const hint = el('p', '');
  hint.setAttribute('role', 'status');
  const time = el('div', 'br-room-time');
  const action = el('div', '');
  panel.append(
    title,
    hint,
    el('p', 'menu-sub', 'Public Solo Respawn. You play as opponents. Bots fill empty seats.'),
    time,
    action,
  );
  body.replaceChildren(panel);
  let guest = false;
  let sent = false;
  let deadline = 0;
  let offer: string | number | undefined;
  let clear = () => {};

  function update(msg: SoloRoom, start: (ticket: number) => void): void {
    if (sent || (guest && msg.state !== 'guest')) return;
    clear();
    guest = msg.state === 'guest';
    const host = msg.state === 'host';
    const current = host ? msg.key : msg.state === 'ready' ? msg.ticket : 'guest';
    const received = Date.now();
    const { remainingMs } = msg;
    // A repeat of the same ticket must not buy extra time.
    deadline = Math.min(offer === current ? deadline : Infinity, received + remainingMs);
    offer = current;
    const scope = new AbortController();
    const { signal } = scope;
    let timer: ReturnType<typeof setTimeout>;
    let manual: HTMLInputElement | undefined;
    function stop(): void {
      scope.abort();
      clearTimeout(timer);
      if (manual) manual.value = '';
    }
    clear = () => {
      stop();
      action.replaceChildren();
    };
    function expire(): void {
      clear();
      title.textContent = 'Invite expired';
      hint.textContent = 'Cancel to return to the menu.';
      time.textContent = '';
    }
    if (
      !Number.isInteger(remainingMs) ||
      remainingMs <= 0 ||
      remainingMs > (host ? 120_000 : 30_000) ||
      (host && !validSoloKey(msg.key)) ||
      (msg.state === 'ready' && (!Number.isSafeInteger(msg.ticket) || msg.ticket <= 0))
    ) {
      expire();
      return;
    }

    title.textContent = host ? 'Invite a friend' : guest ? 'Invite accepted' : 'Guest ready';
    hint.textContent = host
      ? 'Send the link to one friend. You start when they join.'
      : guest
        ? 'Waiting for your friend to start.'
        : 'Check with your friend before you start.';

    function check(left = deadline - Date.now()): boolean {
      if (signal.aborted) return false;
      if (left <= 0 || left > remainingMs) {
        expire();
        return false;
      }
      return true;
    }
    function tick(): void {
      clearTimeout(timer);
      const left = deadline - Date.now();
      if (!check(left)) return;
      time.textContent = `${host ? 'Link expires in' : 'Time left'} ${clockText(left / 1000)}`;
      timer = setTimeout(tick, left % 1000 || 1000);
    }
    // Keep an assistive click with no preceding press possible. A held
    // pointer or Space must not survive a trip to another app.
    let pressed: boolean | undefined;
    const interrupt = () => {
      if (pressed) pressed = false;
    };
    document.addEventListener(
      'visibilitychange',
      () => {
        interrupt();
        tick();
      },
      { signal },
    );
    tick();
    if (guest || signal.aborted) return;
    const button = el('button', 'menu-btn primary', host ? 'Copy invite' : 'Start together');
    button.type = 'button';
    button.setAttribute('aria-live', 'polite');
    action.append(button);
    const press = () => {
      pressed = !document.hidden;
    };
    button.addEventListener('pointerdown', press, { signal });
    button.addEventListener('pointercancel', interrupt, { signal });
    button.addEventListener(
      'keydown',
      (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        if (event.repeat) event.preventDefault();
        else press();
      },
      { signal },
    );
    button.addEventListener(
      'click',
      async (event) => {
        const fresh = !event.detail ? pressed !== false : event.detail === 1 && pressed;
        pressed = undefined;
        if (!fresh || button.disabled || document.hidden || !check()) return;
        button.disabled = true;
        if (msg.state === 'ready') {
          sent = true;
          stop();
          // Keep Cancel in place under a possible second tap.
          button.textContent = 'Starting…';
          time.textContent = 'Waiting for the server';
          start(msg.ticket);
          return;
        }
        if (msg.state !== 'host') return;
        const url = soloInviteUrl(msg.key);
        try {
          await navigator.clipboard.writeText(url);
          if (!check()) return;
          button.textContent = 'Link copied!';
          button.disabled = false;
        } catch {
          if (!check()) return;
          hint.textContent = 'Copy this link and send it to your friend.';
          manual = el('input', 'menu-input');
          manual.readOnly = true;
          manual.setAttribute('aria-label', 'Copy invite link manually');
          manual.value = url;
          const field = manual;
          field.addEventListener('click', () => field.select(), { signal });
          action.replaceChildren(field);
          if (!document.hidden) {
            field.focus({ preventScroll: true });
            field.select();
          }
        }
      },
      { signal },
    );
  }
  return { update, dispose: () => clear() };
}
