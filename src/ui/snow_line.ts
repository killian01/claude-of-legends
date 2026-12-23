// The one line a player is told of the Snowfall (CONTEXT.md: Snowball): the
// first time this match that a snowball is in their hand, what throws it. The
// chip in the bar keeps saying it after. Pure, stepped by the HUD.

export const SNOWBALL_LINE = 'Snowball in hand: attack an enemy champion to throw it.';

export class SnowLine {
  private told = false;

  step(held: boolean): string | null {
    if (!held || this.told) return null;
    this.told = true;
    return SNOWBALL_LINE;
  }
}
