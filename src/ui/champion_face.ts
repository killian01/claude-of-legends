// Where the face stands in each champion's upright illustration
// (public/portraits), for a round picture too small for the whole of it: the
// face's middle and how wide to look, in percent of the picture. One not in
// the table is looked at where a standing figure's head is.

// Every illustration is three wide for four high.
const TALL = 4 / 3;

const FACES: Readonly<Record<string, readonly [x: number, y: number, wide: number]>> = {
  ashvyn: [55, 28, 30],
  dain: [51, 20, 30],
  elowen: [47, 18, 28],
  fenn: [51, 27, 30],
  korrath: [50, 14, 32],
  maera: [57, 22, 28],
  nisk: [37, 27, 42],
  ostrand: [38, 12, 28],
  rhoka: [74, 25, 34],
  sabran: [38, 19, 28],
  sylra: [53, 28, 36],
  torv: [40, 29, 38],
  vesk: [30, 51, 26],
  ysmer: [57, 28, 28],
};
const STANDING = [50, 20, 40] as const;

// The picture's width and place inside a square that shows the face alone, in
// percent of the square.
export function facePlace(champion: string): { width: number; left: number; top: number } {
  const [x, y, wide] = FACES[champion] ?? STANDING;
  const width = 10_000 / wide;
  const inside = (at: number, size: number): number =>
    Math.min(0, Math.max(100 - size, 50 - (at / 100) * size));
  return { width, left: inside(x, width), top: inside(y, width * TALL) };
}
