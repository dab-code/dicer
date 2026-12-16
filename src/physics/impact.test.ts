import { describe, expect, it } from 'vitest';
import { IMPACT_FULL_DV, IMPACT_MIN_DV, impactStrength } from './impact';

const G = -40;
const DT = 1 / 60;

describe('impactStrength', () => {
  it('ignores free fall (gravity only)', () => {
    expect(impactStrength({ x: 3, y: -5, z: 1 }, { x: 3, y: -5 + G * DT, z: 1 }, G, DT)).toBe(0);
  });

  it('ignores small friction changes', () => {
    const dv = IMPACT_MIN_DV * 0.5;
    expect(impactStrength({ x: 4, y: 0, z: 0 }, { x: 4 - dv, y: G * DT, z: 0 }, G, DT)).toBe(0);
  });

  it('detects a floor bounce', () => {
    const s = impactStrength({ x: 0, y: -10, z: 0 }, { x: 0, y: 3, z: 0 }, G, DT);
    expect(s).toBeGreaterThan(0.5);
    expect(s).toBeLessThanOrEqual(1);
  });

  it('grows with impact size and caps at 1', () => {
    const soft = impactStrength({ x: 0, y: 0, z: 0 }, { x: 4, y: G * DT, z: 0 }, G, DT);
    const hard = impactStrength({ x: 0, y: 0, z: 0 }, { x: 10, y: G * DT, z: 0 }, G, DT);
    const huge = impactStrength({ x: 0, y: 0, z: 0 }, { x: IMPACT_FULL_DV * 3, y: G * DT, z: 0 }, G, DT);
    expect(soft).toBeGreaterThan(0);
    expect(hard).toBeGreaterThan(soft);
    expect(huge).toBe(1);
  });
});
