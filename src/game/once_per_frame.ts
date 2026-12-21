// Work that repaints from the world as it stands (the HUD, the minimap) is
// wanted once a tick. A page that draws slower than the world ticks gets
// several ticks between two pictures, and did the same repaint for each:
// five times for one picture at four frames a second, on the machines
// with the least time to spare. Here the first tick after a picture runs
// the work at once, as it always did; a page seen to take more than one
// tick a picture has every tick wait for the picture instead, where one
// run covers them all. A page that draws as fast as the world ticks never
// sees a difference, and a hidden tab, which draws nothing, repaints
// nothing until it is looked at again.

export class OncePerFrame {
  private ticks = 0;
  private owed = false;
  private slow = false;

  constructor(private readonly work: () => void) {}

  // The world moved on: the work is wanted.
  tick(): void {
    this.ticks++;
    if (this.slow || this.ticks > 1) {
      this.owed = true;
      return;
    }
    this.work();
  }

  // A picture is about to be drawn: whatever the ticks since the last one
  // left owed is done now, once.
  frame(): void {
    this.slow = this.ticks > 1;
    this.ticks = 0;
    if (!this.owed) return;
    this.owed = false;
    this.work();
  }
}
