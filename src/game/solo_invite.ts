// A public Solo match, separate from the private 5v5 lobby codes. Keep the
// opaque, connection-scoped value out of request URLs and saved settings.
export function validSoloKey(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{16}$/.test(value);
}

export function parseSoloInvite(hash: string): string | undefined {
  const key = hash.startsWith('#solo=') ? hash.slice(6) : undefined;
  return validSoloKey(key) ? key : undefined;
}

export function soloInviteUrl(token: string, origin = window.location.origin): string {
  if (!validSoloKey(token)) throw Error('Invalid Solo link.');
  return new URL(`/#solo=${token}`, origin).href;
}

// Pasting an invitation on an already open home page may only change
// the fragment. Listen for the lifetime of that page, never in a match.
// Read the current address, since another navigation can beat the event.
export function watchSoloInvite(pick: (key: string) => void, win: Window = window): () => void {
  let stopped = false;
  const stop = () => {
    stopped = true;
    win.removeEventListener('hashchange', open);
  };
  const open = () => {
    if (stopped) return;
    const { hash, pathname, search } = win.location;
    const key = parseSoloInvite(hash);
    // Solo links are rooted at /. Leave /reset and explicit lobby or
    // account links to the same handlers that have priority at boot.
    if (!key || pathname !== '/') return;
    const params = new URLSearchParams(search);
    if (params.has('join') || params.has('confirmed') || params.has('discord')) return;
    stop();
    win.history.replaceState(win.history.state, '', pathname + search);
    pick(key);
  };
  win.addEventListener('hashchange', open);
  // The fragment may have arrived on the result screen. Let both home
  // screens finish wiring their teardown before a pick can close them.
  if (parseSoloInvite(win.location.hash)) queueMicrotask(open);
  return stop;
}
