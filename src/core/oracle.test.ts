import { describe, expect, it } from 'vitest';
import { oracle2d6, oracleD6, oracleModifier, type Likelihood } from './oracle';

describe('oracleD6', () => {
  it('maps every face', () => {
    expect([1, 2, 3, 4, 5, 6].map(oracleD6)).toEqual([
      'No, and…',
      'No',
      'No, but…',
      'Yes, but…',
      'Yes',
      'Yes, and…',
    ]);
  });

  it('rejects out-of-range values', () => {
    expect(() => oracleD6(0)).toThrow();
    expect(() => oracleD6(7)).toThrow();
  });
});

describe('oracleModifier', () => {
  it('maps every face', () => {
    expect([1, 2, 3, 4, 5, 6].map(oracleModifier)).toEqual(['but', null, null, null, null, 'and']);
  });
});

describe('oracle2d6', () => {
  const yesFaces: Record<Likelihood, number[]> = {
    likely: [3, 4, 5, 6],
    even: [4, 5, 6],
    unlikely: [5, 6],
  };

  for (const likelihood of ['likely', 'even', 'unlikely'] as const) {
    it(`answer die for ${likelihood}`, () => {
      for (let a = 1; a <= 6; a++) {
        expect(oracle2d6(a, 3, likelihood).yes).toBe(yesFaces[likelihood].includes(a));
      }
    });
  }

  it('builds the text for every answer/modifier pair', () => {
    for (let a = 1; a <= 6; a++) {
      for (let m = 1; m <= 6; m++) {
        const r = oracle2d6(a, m, 'even');
        const base = a >= 4 ? 'Yes' : 'No';
        const suffix = m === 1 ? ', but…' : m === 6 ? ', and…' : '';
        expect(r.text).toBe(base + suffix);
      }
    }
  });
});
