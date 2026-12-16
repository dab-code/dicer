/** Likelihood for the 2d6 oracle; sets the answer-die threshold. */
export type Likelihood = 'unlikely' | 'even' | 'likely';

export const LIKELIHOODS: readonly Likelihood[] = ['unlikely', 'even', 'likely'];

/** Answer die says yes when its value >= threshold. */
export const ANSWER_THRESHOLD: Record<Likelihood, number> = {
  likely: 3,
  even: 4,
  unlikely: 5,
};

const D6_ANSWERS = ['No, and…', 'No', 'No, but…', 'Yes, but…', 'Yes', 'Yes, and…'] as const;

/** Simple oracle: one d6 value (1-6) to an answer. */
export function oracleD6(value: number): string {
  const answer = D6_ANSWERS[value - 1];
  if (!answer) throw new Error(`d6 value out of range: ${value}`);
  return answer;
}

export type OracleModifier = 'but' | 'and' | null;

export interface Oracle2d6Answer {
  yes: boolean;
  modifier: OracleModifier;
  text: string;
}

/** Modifier die: 1 = "but", 2-5 = none, 6 = "and". */
export function oracleModifier(value: number): OracleModifier {
  if (value === 1) return 'but';
  if (value === 6) return 'and';
  return null;
}

/** 2d6 oracle (One Page Solo Engine style): answer die + modifier die. */
export function oracle2d6(answer: number, modifier: number, likelihood: Likelihood): Oracle2d6Answer {
  const yes = answer >= ANSWER_THRESHOLD[likelihood];
  const mod = oracleModifier(modifier);
  const text = `${yes ? 'Yes' : 'No'}${mod ? `, ${mod}…` : ''}`;
  return { yes, modifier: mod, text };
}
