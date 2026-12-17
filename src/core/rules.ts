import {
  REQUEST_DIE_TYPES,
  type DieResult,
  type RequestDieType,
  type RollRequest,
  type TermRules,
} from './types';

/** Max extra dice one term can gain from exploding. */
export const MAX_EXTRA_DICE = 10;

/*
 * Rule order per term:
 *   1. reroll 1s   (a die showing 1 is rethrown once; the second value stands)
 *   2. explode     (a die at its maximum adds one extra die; extras follow rules 1-2 too)
 *   3. keep/drop   (keep highest/lowest N of all dice, extras included)
 *   4. sum or count (success pool counts kept dice >= target; the term adds no total)
 * Steps 1-2 happen while rolling (decideSettled). Steps 3-4 happen after (scoreTerm).
 */

const DIE_MAX: Record<RequestDieType, number> = {
  d4: 4,
  d6: 6,
  d8: 8,
  d10: 10, // a rolled 0 scores 10
  d12: 12,
  d20: 20,
  d100: 100,
};

/** Highest value a die type can score. */
export function dieMax(type: RequestDieType): number {
  return DIE_MAX[type];
}

/** Rules that really apply: d100 loses explode/reroll, invalid values are removed. Undefined if none left. */
export function normalizeRules(
  type: RequestDieType,
  rules: TermRules | undefined,
): TermRules | undefined {
  if (!rules) return undefined;
  const out: TermRules = {};
  if (type !== 'd100' && rules.rerollOnes) out.rerollOnes = true;
  if (type !== 'd100' && rules.explode) out.explode = true;
  if (rules.keep && rules.keep.count >= 1) {
    out.keep = { mode: rules.keep.mode, count: Math.floor(rules.keep.count) };
  }
  if (rules.successTarget !== undefined && rules.successTarget >= 1) {
    out.successTarget = Math.floor(rules.successTarget);
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/** Rule suffix for notation, fixed order: r1, !, kh/kl, ≥T. Example: "r1!kh3≥7". Empty if no rules. */
export function formatRules(type: RequestDieType, rules: TermRules | undefined): string {
  const r = normalizeRules(type, rules);
  if (!r) return '';
  let text = '';
  if (r.rerollOnes) text += 'r1';
  if (r.explode) text += '!';
  if (r.keep) text += `${r.keep.mode === 'highest' ? 'kh' : 'kl'}${r.keep.count}`;
  if (r.successTarget !== undefined) text += `≥${r.successTarget}`;
  return text;
}

/** Request for advantage (2d20 keep highest) or disadvantage (2d20 keep lowest). */
export function advantageRequest(mode: 'advantage' | 'disadvantage', modifier = 0): RollRequest {
  return {
    counts: { d20: 2 },
    modifiers: modifier === 0 ? {} : { d20: modifier },
    rules: {
      d20: {
        keep: { mode: mode === 'advantage' ? 'highest' : 'lowest', count: 1 },
      },
    },
  };
}

export type SettleDecision = 'none' | 'rethrow' | 'extra';

/**
 * What the controller must do after a die of a term settled with `value`.
 * - 'rethrow': throw this same die again (reroll 1s). Pass `rerolled = true` next time.
 * - 'extra': add one new die of the same type to the term (explode). Count it in `extrasSoFar`.
 * - 'none': the die is final.
 * `rerolled`: this die was already rethrown once. `extrasSoFar`: extra dice already added to this term.
 * The extra die is a normal die: call this for it too, with `rerolled = false`.
 */
export function decideSettled(
  type: RequestDieType,
  rules: TermRules | undefined,
  value: number,
  rerolled: boolean,
  extrasSoFar: number,
): SettleDecision {
  const r = normalizeRules(type, rules);
  if (!r) return 'none';
  if (r.rerollOnes && value === 1 && !rerolled) return 'rethrow';
  if (r.explode && value === dieMax(type) && extrasSoFar < MAX_EXTRA_DICE) return 'extra';
  return 'none';
}

/** Scored term: the input dice with `dropped`/`success` set, subtotal and success count. */
export interface TermScore {
  dice: DieResult[];
  /** Sum of kept dice. 0 for a success pool. */
  subtotal: number;
  /** Kept dice >= target. 0 when the term is not a pool. */
  successes: number;
}

/** Apply steps 3-4 to the settled dice of ONE term (all of the same type). Does not mutate. */
export function scoreTerm(dice: readonly DieResult[], rules: TermRules | undefined): TermScore {
  const type = dice[0]?.type;
  const r = type ? normalizeRules(type, rules) : undefined;
  const dropped = new Set<number>();
  if (r?.keep && r.keep.count < dice.length) {
    const sign = r.keep.mode === 'highest' ? -1 : 1;
    const order = dice
      .map((die, i) => ({ i, value: die.value }))
      .sort((a, b) => sign * (a.value - b.value) || a.i - b.i)
      .map((entry) => entry.i);
    for (const i of order.slice(r.keep.count)) dropped.add(i);
  }
  const target = r?.successTarget;
  let subtotal = 0;
  let successes = 0;
  const scored = dice.map((die, i) => {
    const out: DieResult = { ...die };
    delete out.dropped;
    delete out.success;
    if (dropped.has(i)) {
      out.dropped = true;
    } else if (target !== undefined) {
      if (die.value >= target) {
        out.success = true;
        successes += 1;
      }
    } else {
      subtotal += die.value;
    }
    return out;
  });
  return { dice: scored, subtotal, successes };
}

export interface RollScore {
  dice: DieResult[];
  total: number;
  /** Undefined when no term is a success pool. */
  successes?: number;
}

/**
 * Score a whole roll. Dice keep their order. Total = sum of non-pool terms + modifiers of
 * rolled non-pool types. Pool terms add no number and no modifier; successes are separate.
 */
export function scoreRoll(request: RollRequest, dice: readonly DieResult[]): RollScore {
  const scoredByIndex = new Map<number, DieResult>();
  let total = 0;
  let successes = 0;
  let hasPool = false;
  for (const type of REQUEST_DIE_TYPES) {
    const termDice: DieResult[] = [];
    const indexes: number[] = [];
    dice.forEach((die, i) => {
      if (die.type === type) {
        termDice.push(die);
        indexes.push(i);
      }
    });
    if (indexes.length === 0) continue;
    const rules = normalizeRules(type, request.rules?.[type]);
    const term = scoreTerm(termDice, rules);
    term.dice.forEach((scored, n) => scoredByIndex.set(indexes[n] ?? -1, scored));
    if (rules?.successTarget !== undefined) {
      hasPool = true;
      successes += term.successes;
    } else {
      total += term.subtotal + (request.modifiers[type] ?? 0);
    }
  }
  return {
    dice: dice.map((die, i) => scoredByIndex.get(i) ?? { ...die }),
    total,
    ...(hasPool ? { successes } : {}),
  };
}

/** What to do with extra (exploded) dice when dice are rethrown or removed. */
export interface ExtraRemoval<T> {
  /** Unlocked extras to remove: extras of rethrown or removed dice, recursively. */
  remove: T[];
  /** Locked extras whose parent is rethrown or removed: they stay, no longer tied to a parent. */
  detach: T[];
  /** Parents that stay unchanged but lose an extra: clear their "exploded" mark. */
  unexplode: T[];
}

/**
 * Plan the removal of extra dice. `parentOf` maps each extra die to the die that exploded.
 * `rethrown`: dice that are thrown again (they stay). `drop`: unlocked extras to remove directly.
 * A locked extra is never removed; its own extras stay tied to it.
 */
export function planExtraRemoval<T>(
  parentOf: ReadonlyMap<T, T>,
  rethrown: readonly T[],
  drop: readonly T[],
  isLocked: (die: T) => boolean,
): ExtraRemoval<T> {
  const removed = new Set<T>(drop);
  const detach: T[] = [];
  const queue = [...rethrown, ...drop];
  while (queue.length > 0) {
    const parent = queue.pop() as T;
    for (const [child, p] of parentOf) {
      if (p !== parent || removed.has(child)) continue;
      if (isLocked(child)) {
        if (!detach.includes(child)) detach.push(child);
      } else {
        removed.add(child);
        queue.push(child);
      }
    }
  }
  const unexplode: T[] = [];
  for (const die of removed) {
    const parent = parentOf.get(die);
    if (
      parent !== undefined &&
      !removed.has(parent) &&
      !rethrown.includes(parent) &&
      !unexplode.includes(parent)
    ) {
      unexplode.push(parent);
    }
  }
  return { remove: [...removed], detach, unexplode };
}
