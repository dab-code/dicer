import { describe, expect, it } from 'vitest';
import {
  SHAKE_COOLDOWN_MS,
  SHAKE_FULL,
  SHAKE_THRESHOLD,
  createShakeDetector,
  linearMagnitude,
} from './shake';

/** Feed samples every 16 ms; return all non-null results. */
function feed(values: number[], start = 0): { t: number; s: number }[] {
  const detector = createShakeDetector();
  const out: { t: number; s: number }[] = [];
  values.forEach((m, i) => {
    const t = start + i * 16;
    const s = detector.push(m, t);
    if (s !== null) out.push({ t, s });
  });
  return out;
}

/** A shake: a jolt of `peak` every `periodSamples` samples, rest still. */
function shake(peak: number, jolts: number, periodSamples = 8): number[] {
  const values: number[] = [];
  for (let j = 0; j < jolts; j++) {
    values.push(peak, peak * 0.9);
    for (let k = 2; k < periodSamples; k++) values.push(1);
  }
  return values;
}

describe('createShakeDetector', () => {
  it('ignores a still phone', () => {
    expect(feed(new Array(200).fill(0.3))).toEqual([]);
  });

  it('ignores a single bump, even a hard one', () => {
    expect(feed([1, 1, 60, 55, 50, 1, 1, ...new Array(60).fill(1)])).toEqual([]);
  });

  it('ignores jolts spread wider than the window', () => {
    expect(feed(shake(30, 3, 40))).toEqual([]);
  });

  it('detects a shake of three jolts', () => {
    const out = feed(shake(30, 3));
    expect(out).toHaveLength(1);
    expect(out[0]!.s).toBeCloseTo((30 - SHAKE_THRESHOLD) / (SHAKE_FULL - SHAKE_THRESHOLD));
  });

  it('gives a stronger result for a harder shake, capped at 1', () => {
    const soft = feed(shake(SHAKE_THRESHOLD + 2, 3))[0]!.s;
    const hard = feed(shake(35, 3))[0]!.s;
    const huge = feed(shake(200, 3))[0]!.s;
    expect(hard).toBeGreaterThan(soft);
    expect(soft).toBeGreaterThanOrEqual(0);
    expect(huge).toBe(1);
  });

  it('debounces a long shake', () => {
    const out = feed(shake(30, 12)); // ~1.5 s of shaking
    expect(out).toHaveLength(1);
  });

  it('detects again after the cooldown', () => {
    const cooldownSamples = Math.ceil(SHAKE_COOLDOWN_MS / 16);
    const values = [...shake(30, 3), ...new Array(cooldownSamples).fill(1), ...shake(30, 3)];
    expect(feed(values)).toHaveLength(2);
  });
});

describe('linearMagnitude', () => {
  it('uses acceleration when present', () => {
    expect(linearMagnitude({ x: 3, y: 4, z: 0 }, { x: 0, y: 9.81, z: 0 })).toBeCloseTo(5);
  });

  it('removes gravity when only the gravity reading exists', () => {
    expect(linearMagnitude(null, { x: 0, y: 9.81, z: 0 })).toBeCloseTo(0);
    expect(linearMagnitude({ x: null, y: null, z: null }, { x: 0, y: 29.81, z: 0 })).toBeCloseTo(
      20,
    );
  });

  it('returns 0 with no readings', () => {
    expect(linearMagnitude(null, null)).toBe(0);
  });
});
