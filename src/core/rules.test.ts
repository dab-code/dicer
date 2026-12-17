import { describe, expect, it } from 'vitest';
import {
  MAX_EXTRA_DICE,
  advantageRequest,
  decideSettled,
  dieMax,
  formatRules,
  normalizeRules,
  planExtraRemoval,
  scoreRoll,
  scoreTerm,
} from './rules';
import type { DieResult, RequestDieType, RollRequest, TermRules } from './types';

const dice = (type: RequestDieType, values: number[]): DieResult[] =>
  values.map((value) => ({ type, value }));
const kept = (d: DieResult[]) => d.filter((x) => !x.dropped).map((x) => x.value);

describe('dieMax', () => {
  it('returns the highest score, d10 is 10 and d100 is 100', () => {
    expect(dieMax('d4')).toBe(4);
    expect(dieMax('d10')).toBe(10);
    expect(dieMax('d100')).toBe(100);
  });
});

describe('normalizeRules', () => {
  it('removes explode and reroll for d100', () => {
    expect(normalizeRules('d100', { explode: true, rerollOnes: true })).toBeUndefined();
    expect(normalizeRules('d100', { explode: true, successTarget: 50 })).toEqual({
      successTarget: 50,
    });
  });
  it('removes invalid keep and target', () => {
    expect(
      normalizeRules('d6', {
        keep: { mode: 'highest', count: 0 },
        successTarget: 0,
      }),
    ).toBeUndefined();
  });
  it('returns undefined for no rules', () => {
    expect(normalizeRules('d6', undefined)).toBeUndefined();
    expect(normalizeRules('d6', {})).toBeUndefined();
  });
});

describe('decideSettled', () => {
  it('does nothing without rules', () => {
    expect(decideSettled('d6', undefined, 6, false, 0)).toBe('none');
  });
  it('rethrows a 1 once', () => {
    const rules: TermRules = { rerollOnes: true };
    expect(decideSettled('d6', rules, 1, false, 0)).toBe('rethrow');
    expect(decideSettled('d6', rules, 1, true, 0)).toBe('none');
    expect(decideSettled('d6', rules, 2, false, 0)).toBe('none');
  });
  it('adds an extra die on max value', () => {
    const rules: TermRules = { explode: true };
    expect(decideSettled('d6', rules, 6, false, 0)).toBe('extra');
    expect(decideSettled('d6', rules, 5, false, 0)).toBe('none');
  });
  it('caps extra dice', () => {
    const rules: TermRules = { explode: true };
    expect(decideSettled('d6', rules, 6, false, MAX_EXTRA_DICE - 1)).toBe('extra');
    expect(decideSettled('d6', rules, 6, false, MAX_EXTRA_DICE)).toBe('none');
  });
  it('explodes a d10 on a scored 10 (face 0)', () => {
    expect(decideSettled('d10', { explode: true }, 10, false, 0)).toBe('extra');
    expect(decideSettled('d10', { explode: true }, 9, false, 0)).toBe('none');
  });
  it('ignores explode and reroll for d100', () => {
    expect(decideSettled('d100', { explode: true, rerollOnes: true }, 100, false, 0)).toBe('none');
    expect(decideSettled('d100', { rerollOnes: true }, 1, false, 0)).toBe('none');
  });
  it('reroll 1s comes before explode and the second value stands', () => {
    const rules: TermRules = { rerollOnes: true, explode: true };
    expect(decideSettled('d6', rules, 1, false, 0)).toBe('rethrow');
    expect(decideSettled('d6', rules, 6, true, 0)).toBe('extra'); // rerolled to max, still explodes
    expect(decideSettled('d6', rules, 1, true, 0)).toBe('none');
  });
  it('an extra die is a fresh die and can be rerolled', () => {
    // an extra die is a fresh die: rerolled = false
    expect(decideSettled('d8', { rerollOnes: true, explode: true }, 1, false, 3)).toBe('rethrow');
  });
});

describe('scoreTerm', () => {
  it('sums all dice without rules', () => {
    const t = scoreTerm(dice('d6', [3, 4, 5]), undefined);
    expect(t.subtotal).toBe(12);
    expect(t.successes).toBe(0);
    expect(t.dice.every((d) => !d.dropped)).toBe(true);
  });
  it('keeps highest N', () => {
    const t = scoreTerm(dice('d6', [2, 6, 3, 5]), {
      keep: { mode: 'highest', count: 3 },
    });
    expect(t.subtotal).toBe(14);
    expect(t.dice.map((d) => !!d.dropped)).toEqual([true, false, false, false]);
  });
  it('keeps lowest N', () => {
    const t = scoreTerm(dice('d20', [15, 4]), {
      keep: { mode: 'lowest', count: 1 },
    });
    expect(t.subtotal).toBe(4);
    expect(t.dice[0]?.dropped).toBe(true);
  });
  it('drops the later die on ties', () => {
    const t = scoreTerm(dice('d6', [4, 4, 1]), {
      keep: { mode: 'highest', count: 1 },
    });
    expect(t.dice.map((d) => !!d.dropped)).toEqual([false, true, true]);
  });
  it('keeps all when N >= count', () => {
    const t = scoreTerm(dice('d6', [1, 2]), {
      keep: { mode: 'highest', count: 5 },
    });
    expect(t.subtotal).toBe(3);
    expect(t.dice.some((d) => d.dropped)).toBe(false);
  });
  it('counts successes and gives subtotal 0', () => {
    const t = scoreTerm(dice('d10', [7, 6, 10, 9]), { successTarget: 7 });
    expect(t.successes).toBe(3);
    expect(t.subtotal).toBe(0);
    expect(t.dice.map((d) => !!d.success)).toEqual([true, false, true, true]);
  });
  it('has no successes when target is above die max', () => {
    const t = scoreTerm(dice('d6', [6, 6]), { successTarget: 7 });
    expect(t.successes).toBe(0);
  });
  it('scores d10 face 0 as 10 (max) for a target of 10', () => {
    const t = scoreTerm(dice('d10', [10, 9]), { successTarget: 10 });
    expect(t.successes).toBe(1);
  });
  it('applies keep before counting successes (keep, then count)', () => {
    const t = scoreTerm(dice('d6', [6, 5, 1, 1]), {
      keep: { mode: 'lowest', count: 2 },
      successTarget: 5,
    });
    expect(t.successes).toBe(0);
    const u = scoreTerm(dice('d6', [6, 5, 1, 1]), {
      keep: { mode: 'highest', count: 2 },
      successTarget: 6,
    });
    expect(u.successes).toBe(1);
    expect(u.dice.filter((d) => d.dropped)).toHaveLength(2);
  });
  it('keeps extra exploded dice in keep selection', () => {
    // 4d6 exploded once gives 5 dice; keep highest 3
    const t = scoreTerm(dice('d6', [6, 2, 3, 1, 5]), {
      explode: true,
      keep: { mode: 'highest', count: 3 },
    });
    expect(kept(t.dice).sort()).toEqual([3, 5, 6]);
    expect(t.subtotal).toBe(14);
  });
  it('does not mutate input and clears stale flags', () => {
    const input: DieResult[] = [{ type: 'd6', value: 3, dropped: true, success: true }];
    const t = scoreTerm(input, undefined);
    expect(t.dice[0]?.dropped).toBeUndefined();
    expect(t.dice[0]?.success).toBeUndefined();
    expect(input[0]?.dropped).toBe(true);
  });
  it('keeps flags set by the controller', () => {
    const input: DieResult[] = [{ type: 'd6', value: 6, exploded: true, rerolled: true }];
    const t = scoreTerm(input, undefined);
    expect(t.dice[0]).toMatchObject({ exploded: true, rerolled: true });
  });
  it('handles an empty term', () => {
    expect(scoreTerm([], { successTarget: 3 })).toEqual({
      dice: [],
      subtotal: 0,
      successes: 0,
    });
  });
  it('ignores keep with count < 1', () => {
    const t = scoreTerm(dice('d6', [1, 2]), {
      keep: { mode: 'highest', count: 0 },
    });
    expect(t.subtotal).toBe(3);
  });
});

describe('scoreRoll', () => {
  it('works without rules like the plain sum', () => {
    const r: RollRequest = { counts: { d6: 2 }, modifiers: { d6: 3 } };
    const s = scoreRoll(r, dice('d6', [2, 4]));
    expect(s.total).toBe(9);
    expect(s.successes).toBeUndefined();
  });
  it('applies advantage', () => {
    const s = scoreRoll(advantageRequest('advantage', 2), dice('d20', [7, 15]));
    expect(s.total).toBe(17);
    expect(s.dice[0]?.dropped).toBe(true);
  });
  it('applies disadvantage', () => {
    const s = scoreRoll(advantageRequest('disadvantage'), dice('d20', [7, 15]));
    expect(s.total).toBe(7);
    expect(s.dice[1]?.dropped).toBe(true);
  });
  it('mixes terms and keeps die order', () => {
    const r: RollRequest = {
      counts: { d6: 3, d20: 1 },
      modifiers: { d6: 1, d20: -2 },
      rules: { d6: { keep: { mode: 'highest', count: 2 } } },
    };
    const input = [...dice('d20', [10]), ...dice('d6', [1, 6, 5])];
    const s = scoreRoll(r, input);
    expect(s.dice.map((d) => d.type)).toEqual(['d20', 'd6', 'd6', 'd6']);
    expect(s.total).toBe(8 + 12);
  });
  it('keeps successes separate and excludes pool modifier', () => {
    const r: RollRequest = {
      counts: { d10: 3, d6: 1 },
      modifiers: { d10: 5, d6: 2 },
      rules: { d10: { successTarget: 7 } },
    };
    const s = scoreRoll(r, [...dice('d6', [4]), ...dice('d10', [7, 3, 10])]);
    expect(s.successes).toBe(2);
    expect(s.total).toBe(6);
  });
  it('reports 0 successes when a pool has none', () => {
    const r: RollRequest = {
      counts: { d6: 2 },
      modifiers: {},
      rules: { d6: { successTarget: 6 } },
    };
    const s = scoreRoll(r, dice('d6', [1, 2]));
    expect(s.successes).toBe(0);
    expect(s.total).toBe(0);
  });
  it('sums successes over several pools', () => {
    const r: RollRequest = {
      counts: { d6: 2, d8: 2 },
      modifiers: {},
      rules: { d6: { successTarget: 5 }, d8: { successTarget: 8 } },
    };
    const s = scoreRoll(r, [...dice('d6', [5, 1]), ...dice('d8', [8, 8])]);
    expect(s.successes).toBe(3);
  });
  it('combines exploding with a success pool on extra dice', () => {
    const r: RollRequest = {
      counts: { d6: 2 },
      modifiers: {},
      rules: { d6: { explode: true, successTarget: 6 } },
    };
    // two dice, one exploded into an extra die
    const s = scoreRoll(r, [
      { type: 'd6', value: 6, exploded: true },
      { type: 'd6', value: 2 },
      { type: 'd6', value: 6 },
    ]);
    expect(s.successes).toBe(2);
  });
  it('does not apply modifier of a type with no dice', () => {
    const r: RollRequest = { counts: { d6: 1 }, modifiers: { d6: 1, d8: 9 } };
    expect(scoreRoll(r, dice('d6', [2])).total).toBe(3);
  });
  it('ignores explode and reroll rules on d100 in scoring', () => {
    const r: RollRequest = {
      counts: { d100: 2 },
      modifiers: {},
      rules: { d100: { explode: true, keep: { mode: 'highest', count: 1 } } },
    };
    const s = scoreRoll(r, dice('d100', [100, 20]));
    expect(s.total).toBe(100);
  });
});

describe('advantageRequest', () => {
  it('builds 2d20 keep highest / lowest', () => {
    expect(advantageRequest('advantage')).toEqual({
      counts: { d20: 2 },
      modifiers: {},
      rules: { d20: { keep: { mode: 'highest', count: 1 } } },
    });
    expect(advantageRequest('disadvantage', -1).rules?.d20?.keep?.mode).toBe('lowest');
    expect(advantageRequest('disadvantage', -1).modifiers).toEqual({ d20: -1 });
  });
});

describe('formatRules', () => {
  it('uses the fixed order r1 ! k ≥', () => {
    expect(
      formatRules('d6', {
        successTarget: 5,
        keep: { mode: 'lowest', count: 2 },
        explode: true,
        rerollOnes: true,
      }),
    ).toBe('r1!kl2≥5');
  });
  it('is empty without effective rules', () => {
    expect(formatRules('d100', { explode: true })).toBe('');
  });
});

describe('planExtraRemoval', () => {
  // a exploded into e1, e1 exploded into e2; b exploded into f
  const parentOf = new Map([
    ['e1', 'a'],
    ['e2', 'e1'],
    ['f', 'b'],
  ]);
  const none = () => false;

  it('removes the extras of a rethrown die, recursively, and leaves other terms', () => {
    const plan = planExtraRemoval(parentOf, ['a'], [], none);
    expect(plan.remove.sort()).toEqual(['e1', 'e2']);
    expect(plan.detach).toEqual([]);
    expect(plan.unexplode).toEqual([]); // the rethrown die gets fresh rule flags anyway
  });

  it('removes nothing for a die without extras', () => {
    expect(planExtraRemoval(parentOf, ['e2'], [], none)).toEqual({
      remove: [],
      detach: [],
      unexplode: [],
    });
  });

  it('keeps a locked extra of a rethrown die and detaches it; its own extras stay', () => {
    const plan = planExtraRemoval(parentOf, ['a'], [], (d) => d === 'e1');
    expect(plan.remove).toEqual([]);
    expect(plan.detach).toEqual(['e1']);
  });

  it('clears the exploded mark of a parent that stays when its extra is dropped', () => {
    // same-request roll: parent a is locked, its unlocked extra e1 leaves
    const plan = planExtraRemoval(parentOf, [], ['e1'], (d) => d === 'a');
    expect(plan.remove.sort()).toEqual(['e1', 'e2']);
    expect(plan.unexplode).toEqual(['a']); // not e1: it is removed too
  });

  it('detaches a locked extra of a dropped extra', () => {
    const plan = planExtraRemoval(parentOf, [], ['e1'], (d) => d === 'e2');
    expect(plan.remove).toEqual(['e1']);
    expect(plan.detach).toEqual(['e2']);
    expect(plan.unexplode).toEqual(['a']);
  });
});

describe('decideSettled for a cocked best face (fallback read)', () => {
  it('applies reroll 1s and explode to the accepted value like a normal read', () => {
    const rules: TermRules = { rerollOnes: true, explode: true };
    expect(decideSettled('d6', rules, 1, false, 0)).toBe('rethrow');
    expect(decideSettled('d6', rules, 6, false, 0)).toBe('extra');
  });
});
