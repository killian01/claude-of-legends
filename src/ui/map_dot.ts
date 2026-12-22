// A champion's dot on the corner map: its side's color in a dark rim, the
// viewer's own a little larger, the giant of The Hunt the largest and
// brightest. One drawing for a champion in sight (ui/minimap.ts) and for one
// the screen only tells the place of (render/planet_minimap.ts).

export type DotLook = 'own' | 'ally' | 'enemy';

const FILL: Readonly<Record<DotLook, string>> = {
  own: '#11477c',
  ally: '#153667',
  enemy: '#721f2b',
};
const RIM: Readonly<Record<DotLook, string>> = {
  own: '#b0f2ff',
  ally: '#84caff',
  enemy: '#ff8271',
};
const GIANT_FILL = '#e8402f';
export const GIANT_MORE = 3;

export function dotRadius(look: DotLook, giant: boolean): number {
  return (look === 'own' ? 6.5 : 5.5) + (giant ? GIANT_MORE : 0);
}

export function drawMapDot(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  look: DotLook,
  giant = false,
): void {
  g.beginPath();
  g.arc(x, y, dotRadius(look, giant), 0, Math.PI * 2);
  g.fillStyle = giant && look === 'enemy' ? GIANT_FILL : FILL[look];
  g.fill();
  g.strokeStyle = '#080f1c';
  g.lineWidth = 3;
  g.stroke();
  g.strokeStyle = RIM[look];
  g.lineWidth = 1.5;
  g.stroke();
}
