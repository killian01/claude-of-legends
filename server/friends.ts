import type { Friends } from '../src/net/friends';
import { foldName } from './account_name';
import type { Account, AccountRegistry } from './accounts';
import type { MatchRecord } from './records';

export interface Contacts {
  friends: number[];
  incoming: number[];
  outgoing: number[];
}
const LIMIT = 60;
const empty = (): Contacts => ({ friends: [], incoming: [], outgoing: [] });

export function changeContacts(me: Account, other: Account, action: unknown): boolean {
  if (me.id === other.id) return false;
  const a = me.contacts ?? empty(),
    b = other.contacts ?? empty();
  const linked = a.friends.includes(other.id);
  if (
    action === 'request' &&
    !linked &&
    !a.incoming.includes(other.id) &&
    !a.outgoing.includes(other.id)
  ) {
    if (
      a.outgoing.length >= LIMIT ||
      b.incoming.length >= LIMIT ||
      a.friends.length >= LIMIT ||
      b.friends.length >= LIMIT
    )
      return false;
    a.outgoing.push(other.id);
    b.incoming.push(me.id);
  } else if (
    action === 'accept' &&
    a.incoming.includes(other.id) &&
    b.outgoing.includes(me.id) &&
    !linked
  ) {
    if (a.friends.length >= LIMIT || b.friends.length >= LIMIT) return false;
    a.incoming = a.incoming.filter((id) => id !== other.id);
    b.outgoing = b.outgoing.filter((id) => id !== me.id);
    a.friends.push(other.id);
    b.friends.push(me.id);
  } else if (
    action === 'remove' &&
    (linked || a.incoming.includes(other.id) || a.outgoing.includes(other.id))
  ) {
    for (const key of ['friends', 'incoming', 'outgoing'] as const) {
      a[key] = a[key].filter((id) => id !== other.id);
      b[key] = b[key].filter((id) => id !== me.id);
    }
  } else return false;
  me.contacts = a;
  other.contacts = b;
  return true;
}

export function recentTeam(records: readonly MatchRecord[], me: number): number[] {
  const ids = new Set<number>();
  for (let i = records.length - 1; i >= 0 && ids.size < 8; i--) {
    const match = records[i]!;
    if (match.queue) continue;
    const player = match.players.find((p) => p.accountId === me && !p.way);
    if (!player) continue;
    for (const p of match.players) {
      if (p.team === player.team && p.accountId && p.accountId !== me && !p.way)
        ids.add(p.accountId);
    }
  }
  return [...ids].slice(0, 8);
}

export class FriendService {
  private readonly seen = new Map<number, number>();
  private readonly invites = new Map<number, Map<number, { code: string; until: number }>>();
  private readonly sent = new Map<number, number>();
  constructor(
    private registry: AccountRegistry,
    private records: MatchRecord[],
    private hosting: (id: number, code: string) => boolean,
    private playing: (id: number) => boolean,
  ) {}

  prune(now: number): void {
    for (const [id, at] of this.seen) if (now - at > 60000) this.seen.delete(id);
    for (const [id, at] of this.sent) if (now - at > 60000) this.sent.delete(id);
    for (const [id, invites] of this.invites) {
      for (const [from, inv] of invites) if (inv.until <= now) invites.delete(from);
      if (!invites.size) this.invites.delete(id);
    }
  }

  update(me: Account, body: Record<string, unknown>, now: number): boolean {
    const { action, name, code } = body;
    if (typeof name !== 'string' || name.length > 64) return false;
    const other = this.registry.byCurrentName(foldName(name.trim()));
    if (!other || other.id === me.id) return false;
    if (action === 'invite' || action === 'dismiss') {
      if (!me.contacts?.friends.includes(other.id)) return false;
      if (action === 'dismiss') {
        this.invites.get(me.id)?.delete(other.id);
        return true;
      }
      if (typeof code !== 'string' || !this.hosting(me.id, code)) return false;
      const list = this.invites.get(other.id) ?? new Map();
      if ((list.get(me.id)?.until ?? 0) > now) return false;
      list.set(me.id, { code, until: now + 120000 });
      this.invites.set(other.id, list);
      return true;
    }
    if (action === 'request' && now - (this.sent.get(me.id) ?? -Infinity) < 5000) return false;
    if (!changeContacts(me, other, action)) return false;
    if (action === 'request') this.sent.set(me.id, now);
    this.invites.get(me.id)?.delete(other.id);
    this.invites.get(other.id)?.delete(me.id);
    this.registry.contactsChanged();
    return true;
  }

  view(me: Account, now: number, active: boolean): Friends {
    if (active) this.seen.set(me.id, now);
    const contacts = me.contacts ?? empty();
    const names = (ids: number[]) => ids.flatMap((id) => this.registry.findById(id)?.name ?? []);
    const friends = contacts.friends.flatMap((id) => {
      const a = this.registry.findById(id);
      if (!a?.contacts?.friends.includes(me.id)) return [];
      const inv = this.invites.get(me.id)?.get(id);
      const invite = inv && inv.until > now && this.hosting(id, inv.code) ? inv.code : undefined;
      return [
        {
          name: a.name,
          points: a.points ?? 0,
          online: now - (this.seen.get(id) ?? -Infinity) < 50000 || this.playing(id),
          invite,
        },
      ];
    });
    const known = new Set([...contacts.friends, ...contacts.incoming, ...contacts.outgoing]);
    return {
      name: me.name,
      points: me.points ?? 0,
      friends,
      incoming: names(contacts.incoming),
      outgoing: names(contacts.outgoing),
      recent: names(recentTeam(this.records, me.id).filter((id) => !known.has(id))),
    };
  }
}
