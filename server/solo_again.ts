// Voluntary replay for a pair that actually started together. Keep the two
// seats while playing, then only the original sockets for the result card.
// No invitation URL, owner lookup on a new tab or reservation can join it.
import type { RoyaleResult } from '../src/net/royale_wire';
import type { RoyalePlayer } from './royale_match';
import type { RoyalePick } from './royale_seats';
import type { RoyaleClient, RoyaleDeps } from './royale_service';
import type { SoloChoice } from './solo_room';

const OFFER_MS = 45_000;
const LOAD_MS = 10_000;

interface Side {
  client: RoyaleClient;
  accepted: boolean;
  pick?: RoyalePick;
}
interface Offer {
  ticket: number;
  until: number;
  sides: [Side, Side];
  launching: boolean;
}
type Stage = 'asked' | 'waiting' | 'launch' | 'closed';

export class SoloRematches {
  private readonly partner = new WeakMap<RoyalePlayer, RoyalePlayer>();
  private readonly bySocket = new Map<number, Offer>();
  private nextTicket = 1;

  constructor(
    private readonly deps: Pick<RoyaleDeps, 'client' | 'send' | 'now' | 'blocked'>,
    private readonly free: (client: RoyaleClient) => boolean,
  ) {}

  remember(host: RoyalePlayer, guest: RoyalePlayer): void {
    this.partner.set(host, guest);
  }

  forgetBlocked(players: Iterable<RoyalePlayer>): void {
    for (const host of players) {
      const guest = this.partner.get(host);
      if (guest && this.deps.blocked?.(host.owner, guest.owner)) this.partner.delete(host);
    }
  }

  revokeBlocked(): void {
    for (const [id, pair] of this.bySocket) {
      const [a, b] = pair.sides;
      if (id === a.client.id && this.deps.blocked?.(a.client.accountId, b.client.accountId))
        this.cancel(pair);
    }
  }

  // Replacing either seat (including reconnecting to a held unit) breaks
  // the pairing. Two unrelated admissions never establish a partnership.
  offer(players: ReadonlyMap<number, RoyalePlayer>): void {
    for (const host of players.values()) {
      const guest = this.partner.get(host);
      if (!guest || players.get(guest.clientId) !== guest) continue;
      const a = this.deps.client(host.clientId);
      const b = this.deps.client(guest.clientId);
      if (
        !a ||
        !b ||
        a.accountId !== host.owner ||
        b.accountId !== guest.owner ||
        a.accountId === b.accountId ||
        this.deps.blocked?.(host.owner, guest.owner)
      )
        continue;
      const pair: Offer = {
        ticket: this.nextTicket++,
        until: this.deps.now() + OFFER_MS,
        sides: [
          { client: a, accepted: false },
          { client: b, accepted: false },
        ],
        launching: false,
      };
      this.bySocket.set(a.id, pair);
      this.bySocket.set(b.id, pair);
    }
  }

  onCard(id: number): RoyaleResult['rematch'] {
    const pair = this.bySocket.get(id);
    return pair && { ticket: pair.ticket, remainingMs: Math.max(0, pair.until - this.deps.now()) };
  }

  waiting(id: number): boolean {
    return this.bySocket.has(id);
  }

  private send(pair: Offer, side: Side, state: Stage): void {
    this.deps.send(side.client.id, { t: 'solo_again', ticket: pair.ticket, state });
  }

  private remove(pair: Offer): void {
    for (const side of pair.sides) this.bySocket.delete(side.client.id);
  }

  private cancel(pair: Offer, except?: number): void {
    this.remove(pair);
    for (const side of pair.sides) {
      if (side.client.id === except) continue;
      if (pair.launching) {
        this.deps.send(side.client.id, {
          t: 'error',
          message: 'The rematch could not start together. Neither player entered.',
        });
      } else this.send(pair, side, 'closed');
    }
  }

  leave(id: number): void {
    const pair = this.bySocket.get(id);
    if (pair) this.cancel(pair, id);
  }

  tick(now: number): void {
    for (const [id, pair] of this.bySocket) {
      if (id === pair.sides[0].client.id && now >= pair.until) this.cancel(pair);
    }
  }

  private current(client: RoyaleClient, ticket: number): Offer | undefined {
    const pair = this.bySocket.get(client.id);
    if (!pair || pair.ticket !== ticket || !pair.sides.some((s) => s.client === client)) return;
    const [a, b] = pair.sides;
    if (
      this.deps.now() >= pair.until ||
      !pair.sides.every(
        (s) =>
          this.deps.client(s.client.id) === s.client &&
          s.client.matchId === null &&
          this.free(s.client),
      ) ||
      this.deps.blocked?.(a.client.accountId, b.client.accountId)
    ) {
      this.cancel(pair);
      return;
    }
    return pair;
  }

  answer(client: RoyaleClient, ticket: number, accept: boolean): void {
    if (typeof accept !== 'boolean') return;
    const pair = this.current(client, ticket);
    if (!pair) return;
    if (!accept) {
      this.cancel(pair, pair.launching ? client.id : undefined);
      return;
    }
    const [a, b] = pair.sides;
    const side = a.client === client ? a : b;
    if (side.accepted) return;
    side.accepted = true;
    if (!a.accepted || !b.accepted) {
      this.send(pair, side, 'waiting');
      this.send(pair, side === a ? b : a, 'asked');
      return;
    }
    // Both chose replay. Neither gets a seat until both clients replace
    // the old result screen and acknowledge the new joining screen.
    pair.launching = true;
    pair.until = this.deps.now() + LOAD_MS;
    for (const s of pair.sides) this.send(pair, s, 'launch');
  }

  ready(client: RoyaleClient, ticket: number, pick: RoyalePick): [SoloChoice, SoloChoice] | null {
    const pair = this.current(client, ticket);
    if (!pair?.launching) return null;
    const [a, b] = pair.sides;
    const side = a.client === client ? a : b;
    side.pick ??= pick;
    if (!a.pick || !b.pick) return null;
    this.remove(pair);
    return [
      { client: a.client, pick: a.pick },
      { client: b.client, pick: b.pick },
    ];
  }
}
