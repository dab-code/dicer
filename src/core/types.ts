/** Die types the user can request in the picker. */
export type RequestDieType = 'd4' | 'd6' | 'd8' | 'd10' | 'd12' | 'd20' | 'd100';

/** Physical dice that exist on the table. A d100 is rolled as a d10tens + d10 pair. */
export type PhysicalDieType = 'd4' | 'd6' | 'd8' | 'd10' | 'd10tens' | 'd12' | 'd20';

export const REQUEST_DIE_TYPES: readonly RequestDieType[] = [
  'd4',
  'd6',
  'd8',
  'd10',
  'd12',
  'd20',
  'd100',
];

/** Optional rules for one die-type term. See rules.ts for order and semantics. */
export interface TermRules {
  /** Keep only the highest or lowest `count` dice of the term; the rest are dropped. */
  keep?: { mode: 'highest' | 'lowest'; count: number };
  /** A die showing its maximum adds one extra die to the term (not for d100). */
  explode?: boolean;
  /** A die showing 1 is rethrown one time (not for d100). */
  rerollOnes?: boolean;
  /** Success pool: dice with value >= target count as successes; the term adds no total. */
  successTarget?: number;
}

export interface RollRequest {
  counts: Partial<Record<RequestDieType, number>>;
  /** Flat bonus per die type, applied once per type (e.g. 2d6+3 adds 3 once). */
  modifiers: Partial<Record<RequestDieType, number>>;
  /** Optional rules per die type. */
  rules?: Partial<Record<RequestDieType, TermRules>>;
}

/** One scored die in a finished roll. For d100, `parts` holds the tens/units digits. */
export interface DieResult {
  type: RequestDieType;
  value: number;
  parts?: { tens: number; units: number };
  /** Dropped by keep highest/lowest; does not count. */
  dropped?: boolean;
  /** This die showed its maximum and triggered an extra die. */
  exploded?: boolean;
  /** This die was rethrown once (reroll 1s); `value` is the second value. */
  rerolled?: boolean;
  /** Counts as a success in a success pool. */
  success?: boolean;
}

/** One line of a stacked tool result (card oracle). */
export interface ResultLine {
  /** Short dim label in front of the text, e.g. "Domain". */
  label?: string;
  text: string;
  /** Show large (the answer). */
  big?: boolean;
}

export interface RollResult {
  request: RollRequest;
  notation: string;
  dice: DieResult[];
  total: number;
  /** Total successes over all success-pool terms. Absent when no term is a pool. */
  successes?: number;
  timestamp: number;
  /** Solo tool that made this entry (S4). Absent for normal rolls. */
  tool?: 'coin' | 'card' | 'oracle' | 'oracle2d6';
  /** Text result of a tool, e.g. "Heads"; shown in place of the total. */
  text?: string;
  /** Stacked detail lines for the result popup; `text` stays the one-line summary. */
  lines?: ResultLine[];
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Quat {
  x: number;
  y: number;
  z: number;
  w: number;
}
