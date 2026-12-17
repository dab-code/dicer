import { describe, expect, it } from 'vitest';
import {
  countLeft,
  DEFAULT_ORACLE_SETTINGS,
  deckHasJokers,
  DOMAIN,
  intensity,
  isLastKing,
  JOKER_TEXT,
  loadOracleSettings,
  readCard,
  saveOracleSettings,
  singleText,
  spreadText,
  SPREADS,
  trackerText,
  type CardOracleSettings,
} from './cardOracle';
import { createDeck, JOKERS, RANKS, SUITS, type Card, type PlayingCard, type Rank } from './deck';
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

const on: CardOracleSettings = { ...DEFAULT_ORACLE_SETTINGS, enabled: true };
const card = (rank: Rank, suit: PlayingCard['suit']): PlayingCard => ({ rank, suit });
const MOD: Record<Rank, string> = {
  A: ', but…', '2': '', '3': '', '4': '', '5': '', '6': '', '7': '', '8': '', '9': '', '10': '',
  J: ', and…', Q: ', and…', K: ', and…',
};

describe('readCard answer', () => {
  it('colour: red is Yes, black is No, for every rank, with the modifier', () => {
    for (const suit of SUITS) {
      for (const rank of RANKS) {
        const base = suit === 'H' || suit === 'D' ? 'Yes' : 'No';
        expect(readCard(card(rank, suit), 'colour').answer).toBe(base + MOD[rank]);
      }
    }
  });

  it('high / low: A-6 No, 7-K Yes, for every suit; the Ace is low', () => {
    for (const suit of SUITS) {
      for (const rank of RANKS) {
        const base = ['A', '2', '3', '4', '5', '6'].includes(rank) ? 'No' : 'Yes';
        expect(readCard(card(rank, suit), 'highLow').answer).toBe(base + MOD[rank]);
      }
    }
    expect(readCard(card('A', 'H'), 'highLow').answer).toBe('No, but…');
    expect(readCard(card('K', 'S'), 'highLow').answer).toBe('Yes, and…');
  });
});

describe('domain and intensity', () => {
  it('gives the suit domain and its first word', () => {
    expect(readCard(card('7', 'H'), 'colour')).toMatchObject({
      domain: 'Social · emotions · allies',
      domainShort: 'Social',
    });
    expect(readCard(card('7', 'D'), 'colour').domainShort).toBe('Wealth');
    expect(readCard(card('7', 'C'), 'colour').domainShort).toBe('Action');
    expect(readCard(card('7', 'S'), 'colour').domainShort).toBe('Danger');
    for (const suit of SUITS) expect(DOMAIN[suit].split(' · ')).toHaveLength(3);
  });

  it('maps every rank to its band', () => {
    const bands = RANKS.map(intensity);
    expect(bands).toEqual([
      'Turning point', 'Minor', 'Minor', 'Minor', 'Moderate', 'Moderate', 'Moderate',
      'Major', 'Major', 'Major', 'Story beat', 'Story beat', 'Story beat',
    ]);
  });
});

describe('prompt matrix', () => {
  it('has 52 distinct, non-empty prompts', () => {
    const prompts = (createDeck() as PlayingCard[]).map((c) => readCard(c, 'colour').prompt);
    expect(prompts).toHaveLength(52);
    expect(new Set(prompts).size).toBe(52);
    for (const p of prompts) expect(p.trim().length).toBeGreaterThan(10);
    expect(readCard(card('7', 'H'), 'colour').prompt).toBe(
      'An unexpected arrival among friends or allies',
    );
  });
});

describe('doom clock', () => {
  const kings: Card[] = SUITS.map((s) => card('K', s));
  it('counts Kings and jokers in the draw pile', () => {
    expect(countLeft(createDeck(true), 'K')).toBe(4);
    expect(countLeft(createDeck(true), 'JOKER')).toBe(2);
    expect(countLeft([], 'K')).toBe(0);
    expect(trackerText(createDeck(), false)).toBe('Kings left: 4 / 4');
    expect(trackerText([kings[0]!, JOKERS[0]!], true)).toBe('Kings left: 1 / 4 · Jokers left: 1 / 2');
  });

  it('flags only the last King', () => {
    expect(isLastKing(kings[0]!, [])).toBe(true);
    expect(isLastKing(kings[0]!, [card('2', 'H')])).toBe(true);
    expect(isLastKing(kings[0]!, [kings[1]!])).toBe(false);
    expect(isLastKing(card('Q', 'H'), [])).toBe(false);
    expect(isLastKing(JOKERS[0]!, [])).toBe(false);
  });
});

describe('singleText', () => {
  it('stacks name, answer, domain, intensity, prompt', () => {
    const out = singleText({ card: card('7', 'H'), lastKing: false }, on);
    expect(out.text).toBe('7 of Hearts: Yes · Social · Moderate');
    expect(out.lines).toEqual([
      { text: '7 of Hearts' },
      { text: 'Yes', big: true },
      { label: 'Domain', text: 'Social · emotions · allies' },
      { label: 'Intensity', text: 'Moderate' },
      { label: 'Prompt', text: 'An unexpected arrival among friends or allies' },
    ]);
  });

  it('leaves out the prompt when off and adds the doom line', () => {
    const out = singleText({ card: card('K', 'S'), lastKing: true }, { ...on, prompt: false });
    expect(out.lines.map((l) => l.label)).toEqual([undefined, undefined, 'Domain', 'Intensity', 'Doom']);
    expect(out.lines[4]).toEqual({ label: 'Doom', text: 'the last King is out.' });
    expect(out.text).toBe('King of Spades: No, and… · Danger · Story beat · Doom');
  });

  it('gives the joker text', () => {
    expect(singleText({ card: JOKERS[1]!, lastKing: false }, on).text).toBe(JOKER_TEXT);
  });
});

describe('spreadText', () => {
  it('lists each position with card and reading', () => {
    const draws = [card('7', 'H'), card('K', 'S'), card('2', 'D')].map((c) => ({ card: c, lastKing: false }));
    const out = spreadText(draws, 'line3', { ...on, prompt: false });
    expect(out.text).toBe('7♥ Yes · K♠ No, and… · 2♦ Yes');
    expect(out.lines.filter((l) => l.label).map((l) => l.label)).toEqual(['Past', 'Present', 'Future']);
    expect(out.lines[2]).toEqual({ label: 'Present', text: 'King of Spades: No, and…' });
  });

  it('says when the deck ran out', () => {
    const out = spreadText([{ card: card('A', 'C'), lastKing: false }], 'actionSubject', on);
    expect(out.lines[0]).toEqual({ label: 'Action', text: 'Ace of Clubs: No, but…' });
    expect(out.lines.at(-1)!.text).toBe('Deck ran out: 1 of 2 cards drawn.');
  });

  it('stops at a joker without a ran-out line', () => {
    const out = spreadText(
      [{ card: card('5', 'H'), lastKing: false }, { card: JOKERS[0]!, lastKing: false }],
      'line3',
      on,
    );
    expect(out.lines.at(-1)).toEqual({ label: 'Present', text: JOKER_TEXT });
    expect(out.text).toBe('5♥ Yes · Joker');
  });

  it('has the spread positions', () => {
    expect(SPREADS.line3.positions).toEqual(['Past', 'Present', 'Future']);
    expect(SPREADS.actionSubject.positions).toEqual(['Action', 'Subject']);
    expect(SPREADS.single.positions).toHaveLength(1);
  });
});

describe('settings', () => {
  it('defaults when missing or bad', () => {
    const storage = fakeStorage();
    expect(loadOracleSettings(storage)).toEqual(DEFAULT_ORACLE_SETTINGS);
    expect(loadOracleSettings()).toEqual(DEFAULT_ORACLE_SETTINGS);
    for (const bad of ['not json', 'null', '42', '[]']) {
      storage.data.set('dicer3d.cardOracle', bad);
      expect(loadOracleSettings(storage)).toEqual(DEFAULT_ORACLE_SETTINGS);
    }
  });

  it('round-trips and repairs single bad fields', () => {
    const storage = fakeStorage();
    const s: CardOracleSettings = { enabled: true, method: 'highLow', spread: 'line3', prompt: false, jokers: true };
    saveOracleSettings(storage, s);
    expect(loadOracleSettings(storage)).toEqual(s);
    storage.data.set(
      'dicer3d.cardOracle',
      JSON.stringify({ enabled: 'yes', method: 'dice', spread: 'line3', prompt: 0, jokers: true }),
    );
    expect(loadOracleSettings(storage)).toEqual({ ...DEFAULT_ORACLE_SETTINGS, spread: 'line3', jokers: true });
  });

  it('puts jokers in the deck only with the oracle on', () => {
    expect(deckHasJokers({ ...DEFAULT_ORACLE_SETTINGS, jokers: true })).toBe(false);
    expect(deckHasJokers({ ...on, jokers: true })).toBe(true);
    expect(deckHasJokers(on)).toBe(false);
  });
});
