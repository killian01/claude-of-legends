// What an account opens, as the landing shows it: the same three modes
// the home stands at full height, in the same order and wearing the same
// paintings, so the page behind the door looks like the page in front of
// it. Ranked is here because a visitor knows what it is; Bots and the
// Forge are here because they do not exist offline at all, and a mode you
// have to be shown is a mode worth the space.
//
// Pure data, no DOM, so a test reads the row without a browser;
// ui/landing.ts draws it. The lines are the landing's own and shorter than
// the play tiles' (ui/home_tiles.ts): out here a mode is being named, not
// chosen. The painting is the tile's, so a mode looks the same on both
// sides of the door.

import type { Place } from '../net/commons';
import type { LandingOwn } from '../net/landing';
import type { FrayGameId } from '../sim/content/bouts/games';
import type { RoyaleVariant } from '../sim/royale/types';
import { type TileId, tileArtUrl } from './home_tiles';
import { kept } from './own_panel';
import {
  CLASSIC_LINE,
  CLASSIC_TITLE,
  ONE_LIFE_LINE,
  RESPAWN_LINE,
  ROYALE_LABEL,
  royaleMode,
} from './royale_modes';

export interface LandingMode {
  // The play tile this stands for, which is what pins the two rows together.
  id: TileId;
  title: string;
  line: string;
  // What you would do there, in a verb and as few words as fit under a
  // name on a painting a third of a band wide. The line above says what
  // the mode IS, at a length only the home's tile has room for; this is
  // what the landing draws, because a visitor deciding whether to sign up
  // wants the verb and not the definition.
  call: string;
  // Painted behind it: the same file the tile wears.
  art: string;
}

// The painting the 5v5 wears among the ways in: the ranked tile's, a match
// against people. It was the whole Play now card's until the card became
// the battle royale's door (ADR 0031), and before that the practice
// match's, whose straw dummies were the wrong picture of a public match
// (the maintainer, 2026-10-02).
export const CLASSIC_ART = tileArtUrl('ranked');
// The hero shortcut opens the same pick as Respawn on the Wanderseed card.
export const PLAY_NOW_CALL = 'Battle Royale';
export const HERO_ROYALE_LINE =
  'Respawn on the Wanderseed. Solo is selected by default. You can also play in trios or fives.';

// Accessible description of the 5v5 shortcut.
export const HERO_RANKED_LINE =
  'Ranked from your first match: every match scores on the ladder. No account needed.';

// What the account card says an account adds: the points on every device,
// and the three modes painted beside the form.
export const ACCOUNT_LINE =
  'It keeps your points on every device, and opens ranked, bots and the Forge.';

// What the account card says, by who reads it (the own panel's answer,
// src/net/landing.ts): the account as what keeps what a Guest holds, once
// it holds something, offered and never demanded; the plain offer before
// that, or with no answer; and nothing to an account, whose card is hidden.
export const ACCOUNT_TITLE = 'Create a free account';
export const KEEP_TITLE = 'Keep it on every device';
export const KEEP_LINE =
  'A free account carries your points, your level and your best to every device behind a ' +
  'password, and opens ranked, bots and the Forge.';
export function accountCardWords(own: LandingOwn | null): { title: string; line: string } | null {
  if (own?.account) return null;
  if (own && kept(own)) return { title: KEEP_TITLE, line: KEEP_LINE };
  return { title: ACCOUNT_TITLE, line: ACCOUNT_LINE };
}

// What a way in plays as a Guest (ADR 0024): the battle royale on one of its
// two rule sets (ADR 0031), a Thornfray's game (ADR 0035), or the 5v5 on the Star
// Orchard. `solo`: the quick pick opens on Solo whatever crew size it
// remembers (ADR 0034: Play now stays Respawn in Solo, the match the
// landing's line says is on); the person may still choose a crew on it. A
// Thornfray is Solo by itself. Each leads to its own loop
// (game/guest_route.ts): none falls through to the 5v5's queue.
export type LandingPlay =
  | { to: 'royale'; variant: RoyaleVariant; solo?: true }
  // On the game picked, or on the choice of games without one (an event's
  // way in).
  | { to: 'thornfray'; game?: FrayGameId }
  | { to: 'classic' }
  // A private lobby (ADR 0036): opened anew without a code, joined with one
  // (an invitation, or a code typed on the landing).
  | { to: 'lobby'; code?: string };

// Both the hero shortcuts and the map cards open a match as a Guest.
export interface LandingDoor {
  call: string;
  kind: 'guest';
  play: LandingPlay;
}
export const PLAY_NOW: LandingDoor = {
  call: PLAY_NOW_CALL,
  kind: 'guest',
  play: { to: 'royale', variant: 'respawn', solo: true },
};

// A game of the Thornfray's band (ui/fray_tiles.ts), as a Guest.
export function frayDoor(game?: FrayGameId): LandingDoor {
  return { call: 'Play', kind: 'guest', play: { to: 'thornfray', ...(game ? { game } : {}) } };
}

// A place somebody plays or asks to play in (ui/commons_panel.ts), as a Guest:
// Respawn opens on Solo, the match a newcomer may drop into.
export function placeDoor(place: Place): LandingDoor {
  const play: LandingPlay | null =
    place === 'classic'
      ? { to: 'classic' }
      : place === 'respawn'
        ? PLAY_NOW.play
        : place === 'one_life'
          ? { to: 'royale', variant: 'one_life' }
          : null;
  if (play) return { call: 'Play', kind: 'guest', play };
  return frayDoor(place === 'thornfray' ? undefined : (place as FrayGameId));
}

// Wanderseed offers Respawn and One life. Star Orchard offers the public
// 5v5 and private lobbies (ADR 0036).
interface LandingWayBase {
  // The small word over the name: what kind of match it is.
  kicker: string;
  title: string;
  line: string;
  door: LandingDoor;
}
export type LandingWay =
  | (LandingWayBase & { id: RoyaleVariant; art?: undefined })
  | (LandingWayBase & { id: 'classic' | 'lobby'; art: string });

export const WAYS_LABEL = 'Game modes';

export const LANDING_WAYS: readonly LandingWay[] = [
  {
    id: 'respawn',
    kicker: ROYALE_LABEL,
    title: royaleMode('respawn').title,
    line: RESPAWN_LINE,
    door: PLAY_NOW,
  },
  {
    id: 'one_life',
    kicker: ROYALE_LABEL,
    title: royaleMode('one_life').title,
    line: ONE_LIFE_LINE,
    door: {
      call: royaleMode('one_life').call,
      kind: 'guest',
      play: { to: 'royale', variant: 'one_life' },
    },
  },
  {
    id: 'classic',
    kicker: 'Star Orchard',
    title: CLASSIC_TITLE,
    line: CLASSIC_LINE,
    art: CLASSIC_ART,
    door: { call: 'Play 5v5', kind: 'guest', play: { to: 'classic' } },
  },
  {
    id: 'lobby',
    kicker: 'Star Orchard',
    title: 'Private lobby',
    line: 'Your friends and one shared link. A 5v5 that is never rated.',
    // The home's lobby tile wears it: the door and the lobby look alike.
    art: tileArtUrl('lobby'),
    door: { call: 'Play with friends', kind: 'guest', play: { to: 'lobby' } },
  },
];

export const LANDING_MODES: readonly LandingMode[] = [
  {
    id: 'ranked',
    call: 'Play in ranked',
    title: 'Ranked',
    line: 'The public queue, with a rating, a match history and a place on the rating ladder.',
    art: tileArtUrl('ranked'),
  },
  {
    id: 'bots',
    call: 'Create your bot',
    title: 'Bots',
    line: "Write a bot's playbook in the Academy, spar it in seconds, then send it up the ladder.",
    art: tileArtUrl('bots'),
  },
  {
    id: 'forge',
    call: 'Forge your champion',
    title: 'Forge',
    line: 'Build a champion from scratch, kit and all, then take it into the Forge queue.',
    art: tileArtUrl('forge'),
  },
];
