// What an unlearned spell's button shows on its face. It stands grey; a "+"
// sits on it only while a skill point waits and no separate + button is
// drawn over it (a touch screen taps the face itself); R shows the level it
// waits on. Without a point to spend the face stays empty.

export function unlearnedFace(opts: {
  ultWaitsLevel: number | null;
  offer: boolean;
  separateButton: boolean;
}): string {
  if (opts.ultWaitsLevel !== null) return `Lv${opts.ultWaitsLevel}`;
  return opts.offer && !opts.separateButton ? '+' : '';
}
