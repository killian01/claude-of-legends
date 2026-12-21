// Between a mutual replay decision and the next joining screen, the
// previous world's handlers are gone and the new terrain is loading.
// Bridge only this live socket. There is no reconnect or public fallback.
import type { RoyaleEntry } from './royale_client';
import type { RoyaleClientMsg } from './royale_wire';

type Screen = Pick<Document, 'hidden' | 'addEventListener'>;

export class SoloTransfer {
  private readonly scope = new AbortController();

  constructor(
    private readonly socket: WebSocket,
    readonly ticket: number,
    private readonly screen: Screen = document,
  ) {
    const { signal } = this.scope;
    socket.addEventListener(
      'message',
      (event) => {
        try {
          const message = JSON.parse(String(event.data));
          if (message?.t === 'error') this.discard();
          else if (message?.t === 'probe' && socket.readyState === socket.OPEN)
            socket.send(JSON.stringify({ t: 'probe', n: message.n }));
        } catch {
          // Ignore malformed messages, as during play.
        }
      },
      { signal },
    );
    socket.addEventListener('close', () => this.discard(), { signal });
    screen.addEventListener(
      'visibilitychange',
      () => {
        if (screen.hidden) this.discard();
      },
      { signal },
    );
    const timer = setTimeout(() => this.discard(), 10_000);
    signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
    if (screen.hidden) this.discard();
  }

  discard(): void {
    if (this.scope.signal.aborted) return;
    this.scope.abort();
    if (this.socket.readyState === this.socket.OPEN) {
      this.socket.send(JSON.stringify({ t: 'leave' }));
      this.socket.close();
    }
  }

  take(): WebSocket | null {
    if (
      this.scope.signal.aborted ||
      this.screen.hidden ||
      this.socket.readyState !== this.socket.OPEN
    ) {
      this.discard();
      return null;
    }
    this.scope.abort();
    return this.socket;
  }

  ready(pick: RoyaleEntry): Extract<RoyaleClientMsg, { t: 'solo_continue' }> {
    return {
      t: 'solo_continue',
      ticket: this.ticket,
      championId: pick.championId,
      sigils: [...pick.sigils],
      skin: pick.skin,
    };
  }
}
