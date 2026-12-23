// The bout kinds (CONTEXT.md: Bout; ADR 0035): one line per kind, each its
// own file beside this one, named by a game of games.ts. A kind's record
// carries its version, its fingerprint (computed here from its data:
// functions are left out, so the kind's modules are held by its own
// `version` and by tests/thornfray_bout_versions.test.ts) and
// BOUT_ENGINE_VERSION.

import { fingerprintOf } from '../fingerprint';
import { HUNT } from './hunt';
import { LAST_STANDING } from './last_standing';
import { POINTS } from './points';
import { TEAM_TAKEDOWNS } from './team_takedowns';
import type { BoutKind, BoutKindId } from './types';

export const BOUT_KINDS: readonly BoutKind[] = [TEAM_TAKEDOWNS, HUNT, POINTS, LAST_STANDING];

// The kinds as they were before their takedowns made a champion stronger
// (stature.ts), so a round recorded then still plays: never one a match is
// built on. Each is the kind of today with what has changed since put back;
// tests/thornfray_bout_versions.test.ts holds the rounds they play.
function before(kind: BoutKind, version: number): BoutKind {
  const { stature: _stature, ...rest } = kind;
  return { ...rest, version };
}
export const EARLIER_KINDS: readonly BoutKind[] = [
  before(TEAM_TAKEDOWNS, 1),
  before(HUNT, 2),
  before(POINTS, 1),
  before(LAST_STANDING, 1),
];

export function boutKindOf(
  id: BoutKindId,
  kinds: readonly BoutKind[] = BOUT_KINDS,
): BoutKind | undefined {
  return kinds.find((k) => k.id === id);
}

// The fingerprint of a kind's data: any change to a number, a list or a
// word moves it by itself.
export function boutFingerprint(kind: BoutKind): string {
  return fingerprintOf(kind);
}

// The kind a round was recorded under: its id, its version and its data's
// fingerprint, each as the record says; undefined when this build has none.
export function kindRecorded(
  bout: { kind?: unknown; version?: unknown; fingerprint?: unknown },
  kinds: readonly BoutKind[] = [...BOUT_KINDS, ...EARLIER_KINDS],
): BoutKind | undefined {
  return kinds.find(
    (k) =>
      k.id === bout.kind && k.version === bout.version && boutFingerprint(k) === bout.fingerprint,
  );
}
