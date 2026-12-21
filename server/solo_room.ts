// A link before Play holds two choices on live sockets, never a seat.
// Time here is wall time. Neither the link nor the launch ticket is a
// simulation event, a party membership or permission to share positions.
import { randomBytes } from 'node:crypto';
import type { RoyalePick } from './royale_seats';
import type { RoyaleClient, RoyaleDeps } from './royale_service';

const INVITE_MS = 120_000;
const START_MS = 30_000;

export interface SoloChoice {
  client: RoyaleClient;
  pick: RoyalePick;
}
interface Room {
  host: SoloChoice;
  key: string;
  until: number;
  ready?: { guest: SoloChoice; ticket: number };
}

export class SoloRooms {
  private readonly byKey = new Map<string, Room>();
  private readonly bySocket = new Map<number, Room>();
  private readonly owners = new Set<number>();
  private nextTicket = 1;

  constructor(
    private readonly deps: Pick<RoyaleDeps, 'send' | 'now' | 'blocked' | 'client'>,
    private readonly free: (client: RoyaleClient) => boolean,
  ) {}

  waiting(id: number): boolean {
    return this.bySocket.has(id);
  }

  private available(client: RoyaleClient): boolean {
    return this.deps.client(client.id) === client && client.matchId === null && this.free(client);
  }

  private attach(room: Room, client: RoyaleClient): void {
    this.bySocket.set(client.id, room);
    this.owners.add(client.accountId);
  }

  host(client: RoyaleClient, pick: RoyalePick): void {
    if (!this.available(client) || this.owners.has(client.accountId)) {
      this.deps.send(client.id, {
        t: 'error',
        message: 'Finish your other game or invitation first.',
      });
      return;
    }
    const key = randomBytes(12).toString('base64url');
    const room = { key, host: { client, pick }, until: this.deps.now() + INVITE_MS };
    this.byKey.set(key, room);
    this.attach(room, client);
    this.deps.send(client.id, { t: 'solo_room', state: 'host', key, remainingMs: INVITE_MS });
  }

  // False lets the same link format try a host already in a match.
  join(key: string, client: RoyaleClient, pick: RoyalePick): boolean {
    const room = this.byKey.get(key);
    if (!room || this.expired(room)) return false;
    const host = room.host.client;
    if (!this.available(host)) {
      this.close(room, 'This Solo invitation is no longer available.');
      return false;
    }
    if (
      !this.available(client) ||
      this.owners.has(client.accountId) ||
      this.deps.blocked?.(host.accountId, client.accountId)
    )
      return false;
    this.byKey.delete(key);
    const ticket = this.nextTicket++;
    room.ready = { guest: { client, pick }, ticket };
    room.until = this.deps.now() + START_MS;
    this.attach(room, client);
    this.deps.send(client.id, { t: 'solo_room', state: 'guest', remainingMs: START_MS });
    this.deps.send(host.id, { t: 'solo_room', state: 'ready', ticket, remainingMs: START_MS });
    return true;
  }

  take(client: RoyaleClient, ticket: number): [SoloChoice, SoloChoice] | null {
    const room = this.bySocket.get(client.id);
    if (
      !room ||
      this.expired(room) ||
      room.host.client !== client ||
      !room.ready ||
      room.ready.ticket !== ticket
    )
      return null;
    const guest = room.ready.guest;
    if (
      !this.available(client) ||
      !this.available(guest.client) ||
      this.deps.blocked?.(client.accountId, guest.client.accountId)
    ) {
      this.close(room, 'This Solo invitation is no longer available.');
      return null;
    }
    this.close(room);
    return [room.host, guest];
  }

  leave(id: number): void {
    const room = this.bySocket.get(id);
    if (room) this.close(room, 'Your friend left before the match started.', id);
  }

  revokeBlocked(): void {
    for (const [id, room] of this.bySocket) {
      if (id !== room.host.client.id || !room.ready) continue;
      if (this.deps.blocked?.(room.host.client.accountId, room.ready.guest.client.accountId)) {
        this.close(room, 'This Solo invitation is no longer available.');
      }
    }
  }

  private close(room: Room, message?: string, except?: number): void {
    this.byKey.delete(room.key);
    for (const choice of [room.host, room.ready?.guest]) {
      if (!choice) continue;
      const { id, accountId } = choice.client;
      this.owners.delete(accountId);
      this.bySocket.delete(id);
      if (message && id !== except) this.deps.send(id, { t: 'error', message });
    }
  }

  private expired(room: Room, now = this.deps.now()): boolean {
    if (now < room.until) return false;
    this.close(room, 'This Solo invitation expired. Create a new link to try again.');
    return true;
  }

  tick(now: number): void {
    for (const [id, room] of this.bySocket) {
      if (id === room.host.client.id) this.expired(room, now);
    }
  }
}
