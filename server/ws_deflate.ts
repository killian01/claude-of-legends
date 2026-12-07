// How the game's socket compresses what it sends (permessage-deflate,
// RFC 7692). A match's snapshots go out as JSON every tick, about a
// kilobyte each (20 kB a second for one person in a battle royale), and
// one tick's snapshot repeats most of the last one's text: the same ids,
// keys and names. Deflated with the window carried from message to message
// (context takeover, the extension's default), the stream shrinks about
// ten times (tests/ws_deflate.test.ts measures it), where each message
// deflated alone shrinks about twice. A slow or far link then carries a
// match in a fraction of the bytes, and its snapshots stop queueing behind
// each other.
//
// A browser offers the extension on its own; a client that does not (or a
// proxy that strips it) gets the stream raw, as before. With the window
// carried, ws deflates every message whatever its size (its threshold
// applies only without context takeover). The zlib work runs on libuv's
// thread pool, not in the tick, at about a tenth of a millisecond a
// snapshot; each open socket holds its own deflate window, about 300 kB.
//
// level 1: the cheapest pass; with the carried window it already finds the
// repeats, which is where the gain is (level 6 gains a third more for half
// again the work).
//
// ws.bufferedAmount, read by server/snap_pace.ts, now counts deflated bytes
// once they reach the socket, so its 64 kB limit holds more seconds of the
// stream; the probe's round trip is what marks a stalled link behind.

import type { PerMessageDeflateOptions } from 'ws';

export const STREAM_DEFLATE: PerMessageDeflateOptions = {
  zlibDeflateOptions: { level: 1 },
};

// A connection that sent less than this gets no line at its close (a page
// that opened and closed without a match).
export const STREAM_LINE_MIN_BYTES = 64 * 1024;

// The line logged when a connection closes: what the game handed its socket
// (JSON text) and what went out on the wire, so the log shows the
// extension at work, or a link that did not take it.
export function streamLine(
  clientId: number,
  textBytes: number,
  wireBytes: number,
  extensions: string,
): string | null {
  if (textBytes < STREAM_LINE_MIN_BYTES) return null;
  const deflated = extensions.includes('permessage-deflate');
  const kb = (b: number): number => Math.round(b / 1024);
  return (
    `[ws] client ${clientId} stream ${deflated ? 'deflated' : 'not deflated'}: ` +
    `${kb(textBytes)} kB of text as ${kb(wireBytes)} kB on the wire`
  );
}
