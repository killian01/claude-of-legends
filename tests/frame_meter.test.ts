import { expect, it } from 'vitest';
import { FrameMeter } from '../src/render/frame_meter';

it('measures draws, including slow frames, and starts the next window at the last draw', () => {
  const meter = new FrameMeter();
  for (let i = 0; i <= 80; i++) meter.draw(i * 20);
  for (let i = 1; i < 10; i++) meter.draw(1600 + i * 40);
  expect(meter.draw(2000)).toEqual({ fps: 45, p95: 40 });
  for (let i = 1; i < 120; i++) meter.draw(2000 + (i * 1000) / 60);
  expect(meter.draw(4000)).toEqual({ fps: 60, p95: 17 });
});

it('forgets intervals spanning a hidden tab', () => {
  const meter = new FrameMeter();
  meter.draw(0);
  meter.draw(500);
  meter.reset();
  expect(meter.draw(30000)).toBeNull();
  for (let i = 1; i < 100; i++) meter.draw(30000 + i * 20);
  expect(meter.draw(32000)).toEqual({ fps: 50, p95: 20 });
});
