import type { StorageLike } from './history';
import type { Rng } from './random';

export type Suit = 'S' | 'H' | 'D' | 'C';
export type Rank = 'A' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | 'J' | 'Q' | 'K';

export interface PlayingCard {
  rank: Rank;
  suit: Suit;
}

/** One of the two jokers (card oracle option). */
export interface JokerCard {
  rank: 'JOKER';
  index: 1 | 2;
}

export type Card = PlayingCard | JokerCard;

export const isJoker = (card: Card): card is JokerCard => card.rank === 'JOKER';

export const SUITS: readonly Suit[] = ['S', 'H', 'D', 'C'];
export const RANKS: readonly Rank[] = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

export const SUIT_SYMBOL: Record<Suit, string> = { S: '♠', H: '♥', D: '♦', C: '♣' };
const SUIT_NAME: Record<Suit, string> = { S: 'Spades', H: 'Hearts', D: 'Diamonds', C: 'Clubs' };
const RANK_NAME: Partial<Record<Rank, string>> = { A: 'Ace', J: 'Jack', Q: 'Queen', K: 'King' };

export function isRed(card: PlayingCard): boolean {
  return card.suit === 'H' || card.suit === 'D';
}

/** "Queen of Hearts", "7 of Clubs", "Joker". */
export function cardName(card: Card): string {
  if (isJoker(card)) return 'Joker';
  return `${RANK_NAME[card.rank] ?? card.rank} of ${SUIT_NAME[card.suit]}`;
}

/**
 * Short code of a card: rank + suit ("QH", "10S", "AC"), or "JOKER1" / "JOKER2".
 * Stored decks use it, and it is the face asset name: `<code>.svg`.
 */
export function cardCode(card: Card): string {
  return isJoker(card) ? `JOKER${card.index}` : card.rank + card.suit;
}

/** Uniform [0, 1) from the platform CSPRNG. */
export function cryptoRng(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32;
}

export const JOKERS: readonly JokerCard[] = [
  { rank: 'JOKER', index: 1 },
  { rank: 'JOKER', index: 2 },
];

/** All 52 cards in a fixed order, plus the two jokers if `jokers`. */
export function createDeck(jokers = false): Card[] {
  const cards: Card[] = SUITS.flatMap((suit) => RANKS.map((rank) => ({ rank, suit })));
  return jokers ? [...cards, ...JOKERS] : cards;
}

/** Fisher-Yates shuffle into a new array. */
export function shuffle<T>(items: readonly T[], rng: Rng = cryptoRng): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/**
 * A deck in play: `cards[0]` is the top card. `drawn` is the discard pile in
 * draw order: the last item is the card face-up on top. A reset empties it.
 */
export interface Deck {
  cards: Card[];
  drawn: Card[];
}

export function newDeck(rng: Rng = cryptoRng, jokers = false): Deck {
  return { cards: shuffle(createDeck(jokers), rng), drawn: [] };
}

/** True if the deck (draw pile or discard pile) holds the jokers. */
export function hasJokers(deck: Deck): boolean {
  return [...deck.cards, ...deck.drawn].some(isJoker);
}

/** Shuffle the discard pile back into the draw pile (a drawn joker does this). */
export function reshuffleDiscard(deck: Deck, rng: Rng = cryptoRng): Deck {
  return { cards: shuffle([...deck.cards, ...deck.drawn], rng), drawn: [] };
}

export function cardsLeft(deck: Deck): number {
  return deck.cards.length;
}

/** Take the top card. Returns null when the deck is empty. */
export function drawCard(deck: Deck): { card: Card; deck: Deck } | null {
  const [card, ...rest] = deck.cards;
  return card ? { card, deck: { cards: rest, drawn: [...deck.drawn, card] } } : null;
}

const KEY = 'dicer3d.deck';

function parseCode(text: unknown): Card | null {
  if (typeof text !== 'string') return null;
  if (text === 'JOKER1' || text === 'JOKER2') return JOKERS[Number(text.slice(-1)) - 1]!;
  const rank = text.slice(0, -1) as Rank;
  const suit = text.slice(-1) as Suit;
  return RANKS.includes(rank) && SUITS.includes(suit) ? { rank, suit } : null;
}

function parseCodes(value: unknown): Card[] | null {
  if (!Array.isArray(value)) return null;
  const cards = value.map(parseCode);
  return cards.every((c) => c !== null) ? (cards as Card[]) : null;
}

/**
 * Load the stored deck; a missing or bad value gives a new shuffled deck.
 * Stored form: `{ cards, drawn }` of codes ("QH", "JOKER1"). The old form, a bare array
 * of the remaining cards, loads with an empty discard pile.
 */
export function loadDeck(storage?: StorageLike, rng: Rng = cryptoRng): Deck {
  try {
    const raw = storage?.getItem(KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      const legacy = Array.isArray(parsed);
      const stored = legacy
        ? { cards: parsed, drawn: [] }
        : (parsed as Record<string, unknown> | null);
      const cards = parseCodes(stored?.cards);
      const drawn = parseCodes(stored?.drawn);
      if (cards && drawn) {
        const all = [...cards, ...drawn].map(cardCode);
        // new form: all 52 cards, or 54 with both jokers (all codes distinct)
        const total = legacy ? all.length <= 52 : all.length === 52 || all.length === 54;
        if (new Set(all).size === all.length && total) return { cards, drawn };
      }
    }
  } catch {
    // fall through to a new deck
  }
  return newDeck(rng);
}

export function saveDeck(storage: StorageLike | undefined, deck: Deck): void {
  try {
    storage?.setItem(
      KEY,
      JSON.stringify({ cards: deck.cards.map(cardCode), drawn: deck.drawn.map(cardCode) }),
    );
  } catch {
    // persistence is best-effort
  }
}
