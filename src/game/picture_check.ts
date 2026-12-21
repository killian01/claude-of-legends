// Whether this browser will give a match its picture. The match is drawn
// with WebGL 2, and a browser that refuses it (hardware acceleration turned
// off, a graphics driver the browser no longer trusts, a remote desktop)
// used to be found out only once the match had been chosen, queued for and
// loaded: the renderer failed where it was built and the page stayed on
// whatever was in front of it, with no word. So the page asks before a
// match is entered (src/main.ts), and says what to do instead.
//
// A context is asked for on a canvas of the check's own and handed back at
// once: a browser gives a page only so many. A yes is kept for the page; a
// no is asked again the next time, the setting being one a person can turn
// on. Pure but for the canvas it is handed, so tests/picture_check.test.ts
// can drive it.

export interface PictureCanvas {
  getContext(kind: 'webgl2', attributes?: { failIfMajorPerformanceCaveat: boolean }): unknown;
}

interface LoseContext {
  loseContext?: () => void;
}

interface ContextLike {
  getExtension?: (name: string) => LoseContext | null;
}

export const NO_PICTURE_TITLE = 'This browser cannot draw the match';
export const NO_PICTURE_BODY =
  'The match is drawn in 3D and this browser would not start it. Turn on hardware ' +
  "acceleration in the browser's settings and restart it, or open the game in another browser.";

// A context the page asked for only to see whether it would be given,
// handed back: a courtesy, and nothing to fail on.
export function handBack(gl: unknown): void {
  try {
    (gl as ContextLike).getExtension?.('WEBGL_lose_context')?.loseContext?.();
  } catch {
    // The context was given all the same.
  }
}

// One try: whether the canvas gives a WebGL 2 context.
export function drawsMatch(canvas: PictureCanvas): boolean {
  try {
    const gl = canvas.getContext('webgl2');
    if (!gl) return false;
    handBack(gl);
    return true;
  } catch {
    return false;
  }
}

// The check a page keeps: asked at every match's door, answered from memory
// once the browser has said yes.
export function makePictureCheck(makeCanvas: () => PictureCanvas): () => boolean {
  let known = false;
  return () => {
    if (known) return true;
    let canvas: PictureCanvas;
    try {
      canvas = makeCanvas();
    } catch {
      return false;
    }
    known = drawsMatch(canvas);
    return known;
  };
}
