// A voluntary meeting in Solo Respawn. Only the two live connections
// share the marker. It stays at a public landmark, even if somebody opens
// the cache. Nothing here orders a unit or changes the sim or replay.
import type { SnapRoyale } from '../src/net/royale_wire';
import { isStealthed, isUntargetable } from '../src/sim/combat/status';
import { dist2, type Vec3 } from '../src/sim/geo';
import { insideCap } from '../src/sim/royale/dusk';
import type { CacheState, RoyaleState } from '../src/sim/royale/types';
import type { Vec2 } from '../src/sim/types';
import { InviteDuel } from './invite_duel';
import type { RoyaleMatch, RoyalePlayer } from './royale_match';
import type { RoyaleSimEvent } from './royale_sim';
import { round2 } from './snapshot';

const WAIT_S = 30;
const MEET_S = 60;
const RETRY_S = 20;
// Avoid showing a new private offer just as the light is due to change.
// The original admission clock keeps running while the offer waits.
const INVITE_WINDOW_S = 10;
type Meeting = Extract<SnapRoyale['rally'], { at: Vec3 }>;
type Request = { phase: number; until: number } & (
  | { peer: null; id: number; between: boolean }
  | { peer: RoyalePlayer; meeting: Meeting }
);

function reachable({ dusk }: RoyaleState, c: CacheState): Vec3 | null {
  const next = dusk.next ?? dusk.now;
  if (!c.present || !insideCap(next, c.pos) || !insideCap(dusk.now, c.pos)) return null;
  // The actual marker is sent and checked at wire precision. A boundary
  // cache can otherwise cancel the meeting before either player sees it.
  const at = { x: round2(c.pos.x), y: round2(c.pos.y), z: round2(c.pos.z) };
  return insideCap(next, at) && insideCap(dusk.now, at) ? at : null;
}

// Only rank sites once, after both opt in. Bots contest gold and public
// events. Prefer plain sites outside those events. Public meetings always
// use the center. Only two invited volunteers can opt into a shorter walk.
function landmark(state: RoyaleState, pair?: readonly [Vec2, Vec2]): Vec3 | null {
  const { caches, dusk, seedfalls, risings } = state;
  const cap = dusk.next ?? dusk.now;
  let best: Vec3 | null = null;
  let plain: Vec3 | null = null;
  let plainDistance = Infinity;
  let nearest = Infinity;
  for (const c of caches) {
    const point = reachable(state, c);
    if (!point) continue;
    // Chord length and arc length rank points in the same order. Minimize
    // the longer straight trip. Ignore occupancy, paths and third parties.
    const d = pair
      ? Math.max(dist2(c.pos, pair[0]), dist2(c.pos, pair[1]))
      : dist2(c.pos, cap.center);
    if (
      c.kind === 'plain' &&
      d < plainDistance &&
      !seedfalls.some((s) => dist2(c.pos, s.pos) < 20 * 20) &&
      !risings.some((s) => dist2(c.pos, s.pos) < 20 * 20)
    ) {
      plainDistance = d;
      plain = point;
    }
    if (d >= nearest) continue;
    nearest = d;
    best = point;
  }
  return plain ?? best;
}

export class RoyaleRally {
  // Rejoining the same unit creates a new player and needs fresh consent.
  private readonly requests = new Map<RoyalePlayer, Request>();
  private readonly links = new Map<RoyalePlayer, InviteDuel>();
  private serial = 0;
  private available = false;

  constructor(
    private readonly match: RoyaleMatch,
    private readonly blocked?: (a: number, b: number) => boolean,
  ) {}

  // Admission isn't consent. A second guest can still join the match, but
  // cannot replace an existing invitation or take over a public request.
  invite(host: RoyalePlayer, guest: RoyalePlayer): void {
    if (
      this.links.has(host) ||
      this.links.has(guest) ||
      this.requests.has(host) ||
      this.requests.has(guest)
    )
      return;
    this.reserve(new InviteDuel(host, guest, ++this.serial, this.match.sim.time + MEET_S));
  }

  private reserve(link: InviteDuel): void {
    this.links.set(link.host, link);
    this.links.set(link.guest, link);
  }

  linkFor(p: RoyalePlayer): number | undefined {
    return this.links.get(p)?.ticket;
  }

  private ready(p: RoyalePlayer): boolean {
    const { players, sim } = this.match;
    return (
      players.get(p.clientId) === p &&
      sim.units.get(p.unitId)?.dead === false &&
      !sim.royale.arriving.has(p.unitId)
    );
  }

  private compatible(a: RoyalePlayer, b: RoyalePlayer): boolean {
    return a.owner !== b.owner && this.ready(b) && !this.blocked?.(a.owner, b.owner);
  }

  private candidate(p: RoyalePlayer): RoyalePlayer | null {
    const link = this.links.get(p);
    if (link) {
      const peer = link.other(p);
      return link.phase !== undefined && this.compatible(p, peer) ? peer : null;
    }
    let available: RoyalePlayer | null = null;
    for (const other of this.match.players.values()) {
      if (this.links.has(other)) continue;
      const request = this.requests.get(other);
      if (request?.peer || !this.compatible(p, other)) continue;
      if (request) return other;
      available ??= other;
    }
    return available;
  }

  private cancel(p: RoyalePlayer): void {
    const peer = this.links.get(p)?.other(p) ?? this.requests.get(p)?.peer;
    if (peer) this.links.delete(peer);
    this.links.delete(p);
    if (peer) this.requests.delete(peer);
    this.requests.delete(p);
  }

  // Run even when a paced socket skips this tick's snapshot.
  step(events?: readonly RoyaleSimEvent[]): void {
    const { sim, players, crew, variant, bout } = this.match;
    const r = sim.royale;
    const { phase, phaseEndsAt, now, next } = r.dusk;
    // Reserve only these connections during arrival. Once visible, the
    // invitation ends with either life or the current phase. A request
    // or a meeting has its own deadline, as in the public flow.
    for (const [p, link] of this.links) {
      if (p !== link.host) continue;
      const guest = link.guest;
      const req = this.requests.get(p) ?? this.requests.get(guest);
      if (
        players.get(p.clientId) !== p ||
        players.get(guest.clientId) !== guest ||
        this.blocked?.(p.owner, guest.owner) ||
        sim.time >= (req?.until ?? link.expires) ||
        sim.time >= link.offeredUntil ||
        (link.retryPhase !== undefined && link.retryPhase !== phase) ||
        (link.phase !== undefined && (phase !== link.phase || r.stage !== 'play'))
      ) {
        this.cancel(p);
        continue;
      }
      if (events && req?.peer) link.note(events, sim.tickCount);
      if (link.phase !== undefined && (!this.ready(p) || !this.ready(guest))) {
        this.cancel(p);
        // A third party can kill a volunteer on the way. Only after mutual
        // consent and before any damage between them, allow a single new
        // offer on return. No consent, order or damage clock survives.
        if (
          req?.peer &&
          link.canRetry &&
          (sim.units.get(p.unitId)?.dead || sim.units.get(guest.unitId)?.dead)
        )
          this.reserve(
            new InviteDuel(
              p,
              guest,
              ++this.serial,
              Math.min(sim.time + RETRY_S, phaseEndsAt),
              phase,
            ),
          );
      }
    }
    if (
      players.size < 2 ||
      variant !== 'respawn' ||
      crew !== 1 ||
      bout ||
      r.stage !== 'play' ||
      sim.time >= r.endsAt
    ) {
      this.available = false;
      if (r.stage !== 'drop') this.links.clear();
      if (this.requests.size) this.requests.clear();
      return;
    }
    // The sim clock advances one tick before the next Dusk state arrives.
    // Never discard an unseen admission in this gap. Displayed tickets
    // and requests stay bound to the old deadline.
    if (sim.time >= phaseEndsAt) {
      this.available = false;
      this.requests.clear();
      return;
    }
    this.available = r.caches.some((c) => reachable(r, c));
    if (this.available) {
      for (const [p, link] of this.links) {
        if (
          p === link.host &&
          link.phase === undefined &&
          (link.retryPhase !== undefined ||
            phaseEndsAt - sim.time >= INVITE_WINDOW_S ||
            Math.min(link.expires, r.endsAt) - phaseEndsAt < INVITE_WINDOW_S) &&
          this.ready(p) &&
          this.compatible(p, link.guest)
        )
          link.offer(phase, phaseEndsAt);
      }
    }
    for (const [p, req] of this.requests) {
      if (
        req.phase !== phase ||
        sim.time >= req.until ||
        !this.ready(p) ||
        (req.peer
          ? !this.compatible(p, req.peer) ||
            !insideCap(now, req.meeting.at) ||
            !insideCap(next ?? now, req.meeting.at)
          : !this.available || !this.candidate(p))
      )
        this.cancel(p);
    }
  }

  seek(
    clientId: number,
    seek: boolean,
    link?: number,
    options?: { reply?: number; between?: boolean },
  ): void {
    const p = this.match.players.get(clientId);
    if (!p) return;
    this.step();
    if (link !== this.linkFor(p)) return;
    if (!seek) {
      this.cancel(p);
      return;
    }
    if (this.requests.has(p) || !this.available || !this.ready(p)) return;
    const other = this.candidate(p);
    if (!other) return;
    const { time, royale } = this.match.sim;
    const { phase, phaseEndsAt } = royale.dusk;
    const request = this.requests.get(other);
    const reply = options?.reply;
    const between = link !== undefined && options?.between === true;
    if (reply !== undefined && (!request || request.peer || request.id !== reply)) return;
    const paired = request !== undefined;
    const until = Math.min(time + (paired ? MEET_S : WAIT_S), phaseEndsAt, royale.endsAt);
    if (!paired) {
      this.requests.set(p, { phase, until, peer: null, id: ++this.serial, between });
      return;
    }
    const units = this.match.sim.units;
    const at = landmark(
      royale,
      between && !request.peer && request.between
        ? [units.get(p.unitId)!.pos, units.get(other.unitId)!.pos]
        : undefined,
    );
    if (!at) return;
    const meeting = { at, until };
    this.links.get(p)?.pair();
    this.requests.set(p, { phase, until, peer: other, meeting });
    this.requests.set(other, { phase, until, peer: p, meeting });
  }

  // In the public pool a fresh offer can replace the one under a finger.
  // The number binds Accept to that request without naming its owner.
  writeView(p: RoyalePlayer, snap: SnapRoyale): void {
    const status = this.view(p);
    if (!status) return;
    snap.rally = status;
    const link = this.links.get(p);
    if (link) snap.rallyLink = link.ticket;
    if (status === 'waiting') snap.rallyUntil = this.requests.get(p)!.until;
    else if (status === 'asked') {
      const peer = this.candidate(p);
      const request = peer && this.requests.get(peer);
      if (request?.peer === null) {
        snap.rallyUntil = request.until;
        if (!link) snap.rallyAsk = request.id;
      }
    } else if (link && status === 'open')
      snap.rallyUntil = Math.min(link.expires, link.offeredUntil, this.match.sim.royale.endsAt);
  }

  view(p: RoyalePlayer): SnapRoyale['rally'] {
    const req = this.requests.get(p);
    if (req) {
      if (!req.peer) return 'waiting';
      // Only name a unit already in this viewer's sight and valid for an
      // attack. Never store that id on the marker shared by both seats.
      const { sim } = this.match;
      const rival = req.peer.unitId;
      const target = sim.units.get(rival);
      if (
        target?.kind === 'champion' &&
        target.team !== p.team &&
        !target.dead &&
        target.hp > 0 &&
        !sim.royale.arriving.has(rival) &&
        sim.isVisible(p.team, rival) &&
        !isStealthed(target, sim.time) &&
        !isUntargetable(target, sim.time)
      )
        return { ...req.meeting, rival };
      return req.meeting;
    }
    if (!this.available || !this.ready(p)) return;
    const other = this.candidate(p);
    if (other) return this.requests.has(other) ? 'asked' : 'open';
  }
}
