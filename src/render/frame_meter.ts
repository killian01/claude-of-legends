// Local PC diagnostic (?fps=1). Count only completed game draws. A skipped
// render increases the next interval instead of inflating the frame rate.
export class FrameMeter {
  private last: number | null = null;
  private elapsed = 0;
  private readonly intervals: number[] = [];

  reset() {
    this.last = null;
    this.elapsed = 0;
    this.intervals.length = 0;
  }

  draw(at: number) {
    const previous = this.last;
    this.last = at;
    if (previous === null || at <= previous) return null;
    const dt = at - previous;
    this.intervals.push(dt);
    this.elapsed += dt;
    if (this.elapsed < 2000) return null;
    const fps = Math.round((1000 * this.intervals.length) / this.elapsed);
    this.intervals.sort((a, b) => a - b);
    const p95 = Math.round(this.intervals[Math.ceil(this.intervals.length * 0.95) - 1]!);
    this.elapsed = 0;
    this.intervals.length = 0;
    return { fps, p95 };
  }
}

export function showFrameMeter(container: HTMLElement) {
  const meter = new FrameMeter();
  const label = document.createElement('div');
  label.style.cssText = `
    position:absolute; top:calc(var(--safe-top, 0px) + 60px); right:12px; z-index:20;
    pointer-events:none; padding:4px 8px; border-radius:4px;
    background:#071122df; color:#e4ffef; font:12px/1.3 monospace;
  `;
  label.hidden = true;
  container.appendChild(label);
  return {
    draw(at: number) {
      if (document.hidden) return;
      const sample = meter.draw(at);
      if (!sample) return;
      label.hidden = false;
      label.textContent = `${sample.fps} FPS · p95 ${sample.p95} ms`;
    },
    reset() {
      meter.reset();
      label.hidden = true;
    },
    dispose: () => label.remove(),
  };
}
