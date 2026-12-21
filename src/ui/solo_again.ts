export interface SoloAgainControl {
  button: HTMLButtonElement;
  update(state: 'asked' | 'waiting' | 'closed'): void;
  accepted(): boolean;
  dispose(): void;
}

// Each result owns its offer. Keep the same grid cell when it closes so
// a late tap can never turn into a different way out of the result.
export function soloAgain(
  offer: { ticket: number; remainingMs: number },
  send: (accept: boolean) => void,
): SoloAgainControl {
  const button = document.createElement('button');
  button.type = 'button';
  button.setAttribute('aria-live', 'polite');
  // The secondary button can be only 100px wide on a phone.
  button.style.whiteSpace = 'normal';
  button.style.lineHeight = '1.05';
  button.style.borderColor = '#68cfc6';
  button.style.color = '#adfff2';
  const scope = new AbortController();
  const { signal } = scope;
  const { ticket, remainingMs } = offer;
  const received = Date.now();
  const expires = received + remainingMs;
  let timer: ReturnType<typeof setTimeout> | undefined;
  type State = 'open' | 'asked' | 'waiting';
  let state: State = 'open';
  let pressed: State | null | undefined;

  function label(text: string, description: string): void {
    button.textContent = text;
    button.title = description;
    button.setAttribute('aria-description', description);
  }
  function close(text: string): void {
    if (signal.aborted) return;
    scope.abort();
    clearTimeout(timer);
    button.disabled = true;
    button.style.background = '';
    button.style.color = '';
    button.style.borderColor = '';
    button.style.opacity = '0.6';
    button.style.cursor = 'default';
    label(text, 'This rematch is no longer available.');
  }
  function live(): boolean {
    const now = Date.now();
    if (now < received || now >= expires) close('Expired');
    return !signal.aborted;
  }
  function cancel(): void {
    close('Cancelled');
    send(false);
  }
  function update(next: 'asked' | 'waiting' | 'closed'): void {
    if (!live()) return;
    if (next === 'closed') close('Closed');
    // Neither an acknowledgement nor an incoming request can stand in for
    // our click. Crossed requests keep Cancel usable while we wait.
    else if (next === 'asked' && state === 'open') {
      state = 'asked';
      button.style.background = '#90ebd5';
      button.style.color = '#0c2529';
      button.style.textShadow = 'none';
      label('Accept rematch', 'Your friend wants another public Solo match with you.');
    }
  }
  const control = {
    button,
    update,
    accepted: () => live() && state === 'waiting' && !document.hidden,
    dispose: () => close('Closed'),
  };
  if (
    !Number.isSafeInteger(ticket) ||
    ticket <= 0 ||
    !Number.isInteger(remainingMs) ||
    remainingMs <= 0 ||
    remainingMs > 45_000
  ) {
    close('Expired');
    return control;
  }
  label('Again together', 'Play as opponents in public Solo again if your friend agrees.');
  timer = setTimeout(() => close('Expired'), remainingMs);
  const press = () => {
    pressed = document.hidden ? null : state;
  };
  const interrupt = () => {
    if (pressed) pressed = null;
  };
  document.addEventListener(
    'visibilitychange',
    () => {
      interrupt();
      if (live() && document.hidden && state === 'waiting') cancel();
    },
    { signal },
  );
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
    (event) => {
      // Keyboard and assistive activation can arrive without a pointer.
      const fresh = pressed === state || (pressed === undefined && !event.detail);
      pressed = undefined;
      if (!fresh || event.detail > 1 || !live() || document.hidden) return;
      if (state === 'waiting') {
        cancel();
        return;
      }
      state = 'waiting';
      button.style.background = '';
      button.style.color = '#adfff2';
      label('Waiting · Cancel', 'Waiting for your friend. Cancel this rematch request.');
      send(true);
    },
    { signal },
  );
  return control;
}
