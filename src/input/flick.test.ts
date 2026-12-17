import { describe, expect, it } from 'vitest';
import { FLICK_FULL_SPEED, computeFlick, type PointerSample } from './flick';

/** A straight drag at constant speed (px/ms), sampled every 16 ms. */
function drag(dx: number, dy: number, speed: number, steps = 10): PointerSample[] {
  const len = Math.hypot(dx, dy);
  const out: PointerSample[] = [];
  for (let i = 0; i <= steps; i++) {
    out.push({
      x: 100 + (dx * i) / steps,
      y: 200 + (dy * i) / steps,
      t: (len / speed) * (i / steps),
    });
  }
  return out;
}

describe('computeFlick', () => {
  it('ignores a press without movement', () => {
    expect(computeFlick([{ x: 5, y: 5, t: 0 }])).toBeNull();
    expect(
      computeFlick([
        { x: 5, y: 5, t: 0 },
        { x: 6, y: 5, t: 120 },
      ]),
    ).toBeNull();
  });

  it('ignores a short drag', () => {
    expect(computeFlick(drag(10, 10, 2))).toBeNull();
  });

  it('ignores a drag that stopped before release', () => {
    const samples = drag(200, 0, 1);
    const last = samples[samples.length - 1]!;
    samples.push({ ...last, t: last.t + 300 });
    expect(computeFlick(samples)).toBeNull();
  });

  it('gives the drag direction', () => {
    const f = computeFlick(drag(0, -150, 1.5))!;
    expect(f.dirX).toBeCloseTo(0);
    expect(f.dirY).toBeCloseTo(-1);
    const g = computeFlick(drag(100, 100, 1.5))!;
    expect(g.dirX).toBeCloseTo(Math.SQRT1_2);
    expect(g.dirY).toBeCloseTo(Math.SQRT1_2);
  });

  it('scales strength with release speed, capped at 1', () => {
    const slow = computeFlick(drag(200, 0, 0.6))!.strength;
    const fast = computeFlick(drag(200, 0, 2))!.strength;
    const huge = computeFlick(drag(400, 0, FLICK_FULL_SPEED * 4))!.strength;
    expect(slow).toBeGreaterThan(0);
    expect(fast).toBeGreaterThan(slow);
    expect(huge).toBe(1);
  });

  it('uses the release velocity, not the average', () => {
    // slow start, fast end
    const samples: PointerSample[] = [
      { x: 0, y: 0, t: 0 },
      { x: 20, y: 0, t: 200 },
      { x: 40, y: 0, t: 400 },
      { x: 80, y: 0, t: 416 },
      { x: 120, y: 0, t: 432 },
    ];
    expect(computeFlick(samples)!.strength).toBeGreaterThan(0.5);
  });
});
