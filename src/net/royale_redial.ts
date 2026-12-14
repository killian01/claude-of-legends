// Back into the battle royale after the connection drops mid-match. The
// server holds a dropped champion for its owner a while (ROYALE_REJOIN_GRACE_MS
// in server/royale_service.ts, a minute), a bot playing it meanwhile, and a
// new socket of the same owner that enters again takes it back. A phone
// that changes networks, or a link that stalls long enough for the socket
// to give up, used to end the match there with a notice; the page now
// dials again by itself a few times inside the hold, and the champion comes
// back where its bot left it.
//
// Not after the match's end or the own result (One life's fall), not
// before the match was ever on screen (that is a server out of reach), and
// not when the server closed the socket on purpose: another tab of the same
// owner took the place (4409), or a full server refused it (1013). A dial
// says hello alone (REDIAL_ANSWER_MS). Pure: the
// screen hands in what it knows and the clock.

// Under the server's hold of a minute, with room for the last dial's trip.
export const REDIAL_WITHIN_MS = 45_000;
// The wait before each dial, the first at once.
export const REDIAL_DELAYS_MS: readonly number[] = [0, 1000, 3000, 6000, 10_000, 15_000];
// A dial that opens says only hello, which claims a held place and nothing
// else; with nothing back this soon (the match ended meanwhile, the hold
// ran out, a restarted server holds none) the link is told lost.
export const REDIAL_ANSWER_MS = 5000;
// Close codes that are the server's word, not a lost link.
const ON_PURPOSE = new Set([1013, 4401, 4409]);

export interface RedialState {
  // The match was on screen, and has neither ended nor told the own result.
  playing: boolean;
  // The close code of the socket that went.
  code: number;
  // When the link was first lost (ms), and the dials made since.
  lostAt: number;
  dials: number;
}

// The wait before the next dial (ms), or null to give up and say so.
export function redialDelay(s: RedialState, now: number): number | null {
  if (!s.playing || ON_PURPOSE.has(s.code)) return null;
  const wait = REDIAL_DELAYS_MS[s.dials];
  if (wait === undefined) return null;
  if (now + wait - s.lostAt > REDIAL_WITHIN_MS) return null;
  return wait;
}

// The little of a WebSocket the farewell uses: a test hands in a fake.
export interface FarewellSocket {
  send(data: string): void;
  close(): void;
  addEventListener(type: 'open' | 'error', listener: () => void): void;
}

// The page left (its pause menu, Back) while its link was down and dialing:
// the server still holds the champion for this account, and the next Play
// would hand that champion back, in the match just left. One more socket says
// leave, away, alone (no hello, which would claim it) and closes, so the
// hold is let go (server/royale_service.ts). Given up after
// REDIAL_ANSWER_MS: a link still down holds it out its minute.
export function sayLeave(
  open: () => FarewellSocket,
  later: (fn: () => void, ms: number) => void,
): void {
  let sock: FarewellSocket;
  try {
    sock = open();
  } catch {
    return;
  }
  sock.addEventListener('open', () => {
    sock.send(JSON.stringify({ t: 'leave', away: true }));
    sock.close();
  });
  later(() => sock.close(), REDIAL_ANSWER_MS);
}
