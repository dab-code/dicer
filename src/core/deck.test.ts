import { describe, expect, it } from 'vitest';
import {
  cardName,
  cardsLeft,
  createDeck,
  cryptoRng,
  drawCard,
  loadDeck,
  newDeck,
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

const key = (c: { rank: string; suit: string }) => c.rank + c.suit;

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
  });

  it('returns null on an empty deck', () => {
    let deck: Deck = newDeck();
    for (let i = 0; i < 52; i++) deck = drawCard(deck)!.deck;
    expect(cardsLeft(deck)).toBe(0);
    expect(drawCard(deck)).toBeNull();
    expect(cardsLeft(newDeck())).toBe(52); // reset
  });
});

describe('persistence', () => {
  it('round-trips the remaining cards', () => {
    const storage = fakeStorage();
    const deck = drawCard(drawCard(newDeck())!.deck)!.deck;
    saveDeck(storage, deck);
    expect(loadDeck(storage)).toEqual(deck);
  });

  it('keeps an empty deck empty', () => {
    const storage = fakeStorage();
    saveDeck(storage, { cards: [] });
    expect(cardsLeft(loadDeck(storage))).toBe(0);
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
  });
});

describe('cardName', () => {
  it('names face and number cards', () => {
    expect(cardName({ rank: 'Q', suit: 'H' })).toBe('Queen of Hearts');
    expect(cardName({ rank: '7', suit: 'C' })).toBe('7 of Clubs');
  });
});
