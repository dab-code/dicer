import { describe, expect, it } from 'vitest';
import { readCoin } from './coin';
import type { Quat } from './types';

/** Rotation of `deg` degrees about a unit axis. */
function axisAngle(x: number, y: number, z: number, deg: number): Quat {
  const h = (deg * Math.PI) / 360;
  const s = Math.sin(h);
  return { x: x * s, y: y * s, z: z * s, w: Math.cos(h) };
}

describe('readCoin', () => {
  it('reads heads when flat and upright', () => {
    expect(readCoin({ x: 0, y: 0, z: 0, w: 1 })).toBe('heads');
    expect(readCoin(axisAngle(0, 1, 0, 137))).toBe('heads'); // spin about Y keeps heads
    expect(readCoin(axisAngle(1, 0, 0, 20))).toBe('heads');
  });

  it('reads tails when flipped', () => {
    expect(readCoin(axisAngle(1, 0, 0, 180))).toBe('tails');
    expect(readCoin(axisAngle(0, 0, 1, 170))).toBe('tails');
  });

  it('reads edge when standing up', () => {
    expect(readCoin(axisAngle(1, 0, 0, 90))).toBe('edge');
    expect(readCoin(axisAngle(0, 0, 1, -75))).toBe('edge');
  });
});
