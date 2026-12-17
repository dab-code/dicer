import { describe, expect, it } from 'vitest';
import {
  cardCode,
  cardName,
  cardsLeft,
  createDeck,
  cryptoRng,
  drawCard,
  hasJokers,
  isJoker,
  loadDeck,
  newDeck,
  reshuffleDiscard,
  saveDeck,
  shuffle,
  type Deck,
} from './deck';
import type { StorageLike } from './history';

function fakeStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

const key = cardCode;

describe('createDeck', () => {
  it('has 52 unique cards', () => {
    const deck = createDeck();
    expect(deck).toHaveLength(52);
    expect(new Set(deck.map(key)).size).toBe(52);
  });
});

describe('shuffle', () => {
  it('keeps the same cards and does not mutate the input', () => {
    const deck = createDeck();
    const copy = [...deck];
    const out = shuffle(deck, Math.random);
    expect(deck).toEqual(copy);
    expect(out.map(key).sort()).toEqual(deck.map(key).sort());
  });

  it('is Fisher-Yates: rng 0 always swaps with index 0', () => {
    // i=3 swaps with 0 → [d,b,c,a]; i=2 swaps 0 → [c,b,d,a]; i=1 swaps 0 → [b,c,d,a]
    expect(shuffle(['a', 'b', 'c', 'd'], () => 0)).toEqual(['b', 'c', 'd', 'a']);
  });

  it('rng near 1 keeps the order', () => {
    expect(shuffle(['a', 'b', 'c', 'd'], () => 0.999999)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('default rng uses crypto and stays in [0, 1)', () => {
    for (let i = 0; i < 200; i++) {
      const v = cryptoRng();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
    expect(shuffle(createDeck())).toHaveLength(52);
  });
});

describe('drawCard / cardsLeft / reset', () => {
  it('draws the top card and removes it', () => {
    let deck: Deck = newDeck(() => 0.5);
    const top = deck.cards[0];
    const result = drawCard(deck)!;
    expect(result.card).toEqual(top);
    deck = result.deck;
    expect(cardsLeft(deck)).toBe(51);
    expect(deck.cards.map(key)).not.toContain(key(top!));
    expect(deck.drawn).toEqual([top]);
  });

  it('keeps the drawn cards in draw order, last on top', () => {
    const start = newDeck(() => 0.5);
    const first = drawCard(start)!;
    const second = drawCard(first.deck)!;
    expect(second.deck.drawn).toEqual([first.card, second.card]);
    expect(start.drawn).toEqual([]); // no mutation
  });

  it('returns null on an empty deck', () => {
    let deck: Deck = newDeck();
    for (let i = 0; i < 52; i++) deck = drawCard(deck)!.deck;
    expect(cardsLeft(deck)).toBe(0);
    expect(drawCard(deck)).toBeNull();
    expect(deck.drawn).toHaveLength(52);
    expect(cardsLeft(newDeck())).toBe(52); // reset
    expect(newDeck().drawn).toEqual([]);
  });
});

describe('persistence', () => {
  it('round-trips the remaining and the drawn cards', () => {
    const storage = fakeStorage();
    const deck = drawCard(drawCard(newDeck())!.deck)!.deck;
    saveDeck(storage, deck);
    expect(loadDeck(storage)).toEqual(deck);
  });

  it('keeps an empty deck empty', () => {
    const storage = fakeStorage();
    saveDeck(storage, { cards: [], drawn: createDeck() });
    expect(cardsLeft(loadDeck(storage))).toBe(0);
    expect(loadDeck(storage).drawn).toHaveLength(52);
  });

  it('loads the old stored form (bare array) with an empty pile', () => {
    const storage = fakeStorage();
    storage.data.set('dicer3d.deck', JSON.stringify(['QH', '7C']));
    expect(loadDeck(storage)).toEqual({
      cards: [
        { rank: 'Q', suit: 'H' },
        { rank: '7', suit: 'C' },
      ],
      drawn: [],
    });
  });

  it('gives a new full deck for missing or bad data', () => {
    const storage = fakeStorage();
    expect(cardsLeft(loadDeck(storage))).toBe(52);
    storage.data.set('dicer3d.deck', 'not json');
    expect(cardsLeft(loadDeck(storage))).toBe(52);
    storage.data.set('dicer3d.deck', JSON.stringify(['AS', 'AS']));
    expect(cardsLeft(loadDeck(storage))).toBe(52);
    storage.data.set('dicer3d.deck', JSON.stringify(['ZZ']));
    expect(cardsLeft(loadDeck(storage))).toBe(52);
    // a card in both the deck and the pile, a bad pile, or a missing pile
    storage.data.set('dicer3d.deck', JSON.stringify({ cards: ['AS'], drawn: ['AS'] }));
    expect(loadDeck(storage).drawn).toEqual([]);
    storage.data.set('dicer3d.deck', JSON.stringify({ cards: ['AS'], drawn: ['ZZ'] }));
    expect(cardsLeft(loadDeck(storage))).toBe(52);
    storage.data.set('dicer3d.deck', JSON.stringify({ cards: ['AS'] }));
    expect(cardsLeft(loadDeck(storage))).toBe(52);
    storage.data.set('dicer3d.deck', 'null');
    expect(cardsLeft(loadDeck(storage))).toBe(52);
  });
});

describe('stored deck validation', () => {
  const codes = createDeck().map((c) => key(c));
  it('accepts exactly 52 distinct cards across both lists', () => {
    const storage = fakeStorage();
    storage.data.set('dicer3d.deck', JSON.stringify({ cards: codes.slice(10), drawn: codes.slice(0, 10) }));
    const deck = loadDeck(storage);
    expect(deck.cards).toHaveLength(42);
    expect(deck.drawn).toHaveLength(10);
  });

  it('gives a new deck when cards are missing', () => {
    const storage = fakeStorage();
    storage.data.set('dicer3d.deck', JSON.stringify({ cards: [], drawn: [] }));
    expect(loadDeck(storage)).toMatchObject({ drawn: [] });
    expect(cardsLeft(loadDeck(storage))).toBe(52);
    storage.data.set('dicer3d.deck', JSON.stringify({ cards: codes.slice(1), drawn: [] }));
    expect(cardsLeft(loadDeck(storage))).toBe(52);
  });
});

describe('cardName', () => {
  it('names face and number cards', () => {
    expect(cardName({ rank: 'Q', suit: 'H' })).toBe('Queen of Hearts');
    expect(cardName({ rank: '7', suit: 'C' })).toBe('7 of Clubs');
  });
});

describe('jokers', () => {
  it('createDeck(true) has 54 unique cards with both jokers', () => {
    const deck = createDeck(true);
    expect(deck).toHaveLength(54);
    expect(new Set(deck.map(key)).size).toBe(54);
    expect(deck.filter(isJoker).map(key)).toEqual(['JOKER1', 'JOKER2']);
    expect(hasJokers({ cards: deck, drawn: [] })).toBe(true);
    expect(hasJokers(newDeck())).toBe(false);
    expect(newDeck(() => 0.5, true).cards).toHaveLength(54);
  });

  it('names a joker and codes it as its asset name', () => {
    expect(cardName({ rank: 'JOKER', index: 2 })).toBe('Joker');
    expect(cardCode({ rank: 'JOKER', index: 1 })).toBe('JOKER1');
    expect(cardCode({ rank: '10', suit: 'S' })).toBe('10S');
  });

  it('reshuffleDiscard puts the discard pile back into the draw pile', () => {
    let deck = newDeck(() => 0.5, true);
    for (let i = 0; i < 10; i++) deck = drawCard(deck)!.deck;
    const out = reshuffleDiscard(deck, Math.random);
    expect(out.drawn).toEqual([]);
    expect(out.cards.map(key).sort()).toEqual(createDeck(true).map(key).sort());
    expect(deck.drawn).toHaveLength(10); // no mutation
  });

  it('round-trips a 54-card deck and still loads a stored 52-card deck', () => {
    const storage = fakeStorage();
    const deck = drawCard(newDeck(undefined, true))!.deck;
    saveDeck(storage, deck);
    expect(loadDeck(storage)).toEqual(deck);
    const plain = drawCard(newDeck())!.deck;
    saveDeck(storage, plain);
    expect(loadDeck(storage)).toEqual(plain);
  });

  it('rejects 53 cards, a doubled joker or a bad joker code', () => {
    const storage = fakeStorage();
    const codes = createDeck().map(key);
    for (const extra of [['JOKER1'], ['JOKER1', 'JOKER1'], ['JOKER1', 'JOKER3']]) {
      storage.data.set('dicer3d.deck', JSON.stringify({ cards: [...codes, ...extra], drawn: [] }));
      expect(hasJokers(loadDeck(storage))).toBe(false);
      expect(cardsLeft(loadDeck(storage))).toBe(52);
    }
  });
});
