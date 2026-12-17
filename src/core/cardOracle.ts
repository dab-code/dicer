// Card oracle: an optional reading layer on the card deck (playing-card
// oracles: answer, suit domain, rank intensity, prompt matrix, jokers, doom
// clock and spreads). Pure: no three.js, no DOM.
import {
  cardName,
  isJoker,
  SUIT_SYMBOL,
  type Card,
  type PlayingCard,
  type Rank,
  type Suit,
} from './deck';
import type { StorageLike } from './history';
import type { ResultLine } from './types';

/** Colour: red = Yes. High / Low: 7-K = Yes, A-6 = No. */
export type AnswerMethod = 'colour' | 'highLow';
export type SpreadId = 'single' | 'line3' | 'actionSubject';

export interface CardOracleSettings {
  enabled: boolean;
  method: AnswerMethod;
  spread: SpreadId;
  /** Show the prompt line. */
  prompt: boolean;
  /** Two jokers in the deck (54 cards). */
  jokers: boolean;
}

export const DEFAULT_ORACLE_SETTINGS: CardOracleSettings = {
  enabled: false,
  method: 'colour',
  spread: 'single',
  prompt: true,
  jokers: false,
};

export const ANSWER_METHODS: readonly AnswerMethod[] = ['colour', 'highLow'];
export const SPREAD_IDS: readonly SpreadId[] = ['single', 'line3', 'actionSubject'];

export interface Spread {
  label: string;
  /** One name per card, in draw order (left to right on the table). */
  positions: readonly string[];
}

export const SPREADS: Record<SpreadId, Spread> = {
  single: { label: 'Single', positions: ['Card'] },
  line3: { label: 'Line of 3', positions: ['Past', 'Present', 'Future'] },
  actionSubject: { label: 'Action + Subject', positions: ['Action', 'Subject'] },
};

/** Suit domain: key words, the first one is the short form. */
export const DOMAIN: Record<Suit, string> = {
  H: 'Social · emotions · allies',
  D: 'Wealth · resources · discoveries',
  C: 'Action · conflict · obstacles',
  S: 'Danger · secrets · enemies',
};

/** Prompt matrix, rank part: what happens. Stakes rise with the rank. */
export const RANK_EVENT: Record<Rank, string> = {
  A: 'A sudden reversal',
  '2': 'A small sign',
  '3': 'A minor delay',
  '4': 'A tempting offer',
  '5': 'A broken promise',
  '6': 'A lost advantage',
  '7': 'An unexpected arrival',
  '8': 'A hard choice',
  '9': 'A costly mistake',
  '10': 'A great upheaval',
  J: 'A bold newcomer steps in',
  Q: 'A powerful figure takes notice',
  K: 'A leader makes a decisive move',
};

/** Prompt matrix, suit part: what it concerns. */
export const SUIT_FOCUS: Record<Suit, string> = {
  H: 'among friends or allies',
  D: 'over wealth or a discovery',
  C: 'in a fight or a hard task',
  S: 'in the shadow of danger or secrets',
};

export const JOKER_TEXT = 'Joker: a sudden twist. Discard pile reshuffled.';
export const DOOM_TEXT = 'the last King is out.';

const LOW: readonly Rank[] = ['A', '2', '3', '4', '5', '6'];

export interface CardReading {
  /** "Yes", "No, and…", "Yes, but…" … */
  answer: string;
  domain: string;
  /** First domain word: "Social". */
  domainShort: string;
  intensity: string;
  prompt: string;
}

export function intensity(rank: Rank): string {
  if (rank === 'A') return 'Turning point';
  if (rank === 'J' || rank === 'Q' || rank === 'K') return 'Story beat';
  const n = Number(rank);
  if (n <= 4) return 'Minor';
  return n <= 7 ? 'Moderate' : 'Major';
}

export function cardPrompt(card: PlayingCard): string {
  return `${RANK_EVENT[card.rank]} ${SUIT_FOCUS[card.suit]}`;
}

/** J, Q, K go further ("and"); an Ace turns ("but"); 2-10 add nothing. */
function modifier(rank: Rank): string {
  if (rank === 'A') return ', but…';
  if (rank === 'J' || rank === 'Q' || rank === 'K') return ', and…';
  return '';
}

export function readCard(card: PlayingCard, method: AnswerMethod): CardReading {
  const yes =
    method === 'colour' ? card.suit === 'H' || card.suit === 'D' : !LOW.includes(card.rank);
  const domain = DOMAIN[card.suit];
  return {
    answer: (yes ? 'Yes' : 'No') + modifier(card.rank),
    domain,
    domainShort: domain.split(' · ')[0]!,
    intensity: intensity(card.rank),
    prompt: cardPrompt(card),
  };
}

/** Cards of `rank` ('K' or 'JOKER') still in `cards` (the draw pile). */
export function countLeft(cards: readonly Card[], rank: 'K' | 'JOKER'): number {
  return cards.filter((c) => c.rank === rank).length;
}

/** Doom clock: the tracker line for the Card tab. */
export function trackerText(cards: readonly Card[], jokers: boolean): string {
  const kings = `Kings left: ${countLeft(cards, 'K')} / 4`;
  return jokers ? `${kings} · Jokers left: ${countLeft(cards, 'JOKER')} / 2` : kings;
}

/** True when `card` is the last King: no King is left in the draw pile after it. */
export function isLastKing(card: Card, cardsAfter: readonly Card[]): boolean {
  return card.rank === 'K' && countLeft(cardsAfter, 'K') === 0;
}

/** One drawn card of an oracle draw; `lastKing` from isLastKing at draw time. */
export interface OracleDraw {
  card: Card;
  lastKing: boolean;
}

export interface OracleText {
  /** One line for history. */
  text: string;
  /** Stacked lines for the result popup. */
  lines: ResultLine[];
}

const shortName = (card: PlayingCard): string => card.rank + SUIT_SYMBOL[card.suit];
const doomLine: ResultLine = { label: 'Doom', text: DOOM_TEXT };

/** Result of a single-card oracle draw. */
export function singleText(draw: OracleDraw, settings: CardOracleSettings): OracleText {
  const { card } = draw;
  if (isJoker(card)) {
    return {
      text: JOKER_TEXT,
      lines: [{ text: 'Joker' }, { text: 'A sudden twist', big: true }, { text: 'Discard pile reshuffled.' }],
    };
  }
  const r = readCard(card, settings.method);
  const lines: ResultLine[] = [
    { text: cardName(card) },
    { text: r.answer, big: true },
    { label: 'Domain', text: r.domain },
    { label: 'Intensity', text: r.intensity },
  ];
  if (settings.prompt) lines.push({ label: 'Prompt', text: r.prompt });
  if (draw.lastKing) lines.push(doomLine);
  const doom = draw.lastKing ? ' · Doom' : '';
  return { text: `${cardName(card)}: ${r.answer} · ${r.domainShort} · ${r.intensity}${doom}`, lines };
}

/**
 * Result of a spread. `draws` may be shorter than the spread: the deck ran
 * out, or a joker (the last draw) stopped the spread.
 */
export function spreadText(
  draws: readonly OracleDraw[],
  spread: SpreadId,
  settings: CardOracleSettings,
): OracleText {
  const { positions } = SPREADS[spread];
  const lines: ResultLine[] = [];
  const summary: string[] = [];
  draws.forEach(({ card, lastKing }, i) => {
    const label = positions[i]!;
    if (isJoker(card)) {
      lines.push({ label, text: JOKER_TEXT });
      summary.push('Joker');
      return;
    }
    const r = readCard(card, settings.method);
    lines.push({ label, text: `${cardName(card)}: ${r.answer}` });
    lines.push({ text: `${r.domainShort} · ${r.intensity}` });
    if (settings.prompt) lines.push({ text: r.prompt });
    if (lastKing) lines.push(doomLine);
    summary.push(`${shortName(card)} ${r.answer}`);
  });
  const last = draws[draws.length - 1];
  if (draws.length < positions.length && !(last && isJoker(last.card))) {
    lines.push({ text: `Deck ran out: ${draws.length} of ${positions.length} cards drawn.` });
  }
  return { text: summary.join(' · '), lines };
}

const KEY = 'dicer3d.cardOracle';

/** Load the settings; a missing or bad field gets its default. */
export function loadOracleSettings(storage?: StorageLike): CardOracleSettings {
  const d = DEFAULT_ORACLE_SETTINGS;
  try {
    const raw = storage?.getItem(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (typeof parsed !== 'object' || parsed === null) return { ...d };
    const p = parsed as Record<string, unknown>;
    const flag = (v: unknown, def: boolean): boolean => (typeof v === 'boolean' ? v : def);
    return {
      enabled: flag(p.enabled, d.enabled),
      method: ANSWER_METHODS.find((m) => m === p.method) ?? d.method,
      spread: SPREAD_IDS.find((s) => s === p.spread) ?? d.spread,
      prompt: flag(p.prompt, d.prompt),
      jokers: flag(p.jokers, d.jokers),
    };
  } catch {
    return { ...d };
  }
}

export function saveOracleSettings(storage: StorageLike | undefined, settings: CardOracleSettings): void {
  try {
    storage?.setItem(KEY, JSON.stringify(settings));
  } catch {
    // persistence is best-effort
  }
}

/** The deck holds jokers only while the oracle and its Jokers option are on. */
export const deckHasJokers = (s: CardOracleSettings): boolean => s.enabled && s.jokers;
