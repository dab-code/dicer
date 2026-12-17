import { MAX_EXTRA_DICE, formatRules } from '../core/rules';
import type { TermRules } from '../core/types';

export interface RulesHelp {
  open(): void;
}

interface HelpItem {
  /** Notation symbol, gesture or mark, shown in the mono font. */
  symbol: string;
  name: string;
  text: string;
  /** Where to switch it on. */
  where?: string;
}

/** Symbol as the notation line shows it, so help and notation cannot differ. */
const sym = (rules: TermRules): string => formatRules('d6', rules);

const ON_ROW = 'Sliders button on the die row';

const RULE_ITEMS: HelpItem[] = [
  {
    symbol: sym({ keep: { mode: 'highest', count: 3 } }),
    name: 'Keep highest',
    text: 'Only the 3 highest dice count. Pick any number.',
    where: `${ON_ROW} > Keep > High`,
  },
  {
    symbol: sym({ keep: { mode: 'lowest', count: 1 } }),
    name: 'Keep lowest',
    text: 'Only the lowest die counts. Pick any number.',
    where: `${ON_ROW} > Keep > Low`,
  },
  {
    symbol: sym({ explode: true }),
    name: 'Exploding',
    text: `A die that shows its maximum adds one more die. Max ${MAX_EXTRA_DICE} extra dice per die type.`,
    where: `${ON_ROW} > Exploding`,
  },
  {
    symbol: sym({ rerollOnes: true }),
    name: 'Reroll 1s',
    text: 'A die that shows 1 is thrown again one time. The new value stands.',
    where: `${ON_ROW} > Reroll 1s`,
  },
  {
    symbol: sym({ successTarget: 7 }),
    name: 'Success pool',
    text: 'Counts the dice that show 7 or more. This die type adds nothing to the total.',
    where: `${ON_ROW} > Success pool`,
  },
  {
    symbol: '+2',
    name: 'Modifier',
    text: 'Added one time per die type. A success pool ignores it.',
    where: 'Number field on the die row',
  },
  {
    symbol: 'Adv / Dis',
    name: 'Advantage, disadvantage',
    text: 'Rolls 2d20. Adv keeps the highest, Dis keeps the lowest.',
    where: 'Adv and Dis buttons above the die rows',
  },
  {
    symbol: 'Order',
    name: 'When rules combine',
    text: 'Reroll 1s, exploding, keep, then sum or count. Not for d100: exploding and reroll 1s.',
  },
];

const MARK_ITEMS: HelpItem[] = [
  { symbol: '12', name: 'Dimmed and struck', text: 'A dropped die. It does not count.' },
  { symbol: '6!', name: 'Exploded', text: 'This die added one extra die.' },
  { symbol: '4↻', name: 'Rerolled', text: 'This die was a 1 and was thrown again.' },
  { symbol: '8', name: 'Bold', text: 'A success in a success pool.' },
];

const TABLE_ITEMS: HelpItem[] = [
  { symbol: 'tap', name: 'Tap a die', text: 'Rolls that die again. Locked dice ignore taps.' },
  { symbol: 'hold', name: 'Long-press a die', text: 'Locks or unlocks it. A locked die stays on the next roll.' },
  { symbol: 'drag', name: 'Drag on the empty table', text: 'Flick throw. Release to roll.' },
  { symbol: 'shake', name: 'Shake the phone', text: 'Rolls. Turn it off in Settings.' },
];

const CARD_ANSWER_ITEMS: HelpItem[] = [
  { symbol: 'Colour', name: 'Answer by colour', text: 'Red cards (hearts, diamonds) say Yes. Black cards (clubs, spades) say No.' },
  { symbol: 'High', name: 'Answer by high / low', text: 'Ranks 7 to King say Yes. Ace to 6 say No.' },
  { symbol: 'J Q K', name: 'Face cards', text: 'A Jack, Queen or King adds "and…". The answer goes further.' },
  { symbol: 'A', name: 'Ace', text: 'An Ace adds "but…". It is a reversal. In high / low the Ace is low.' },
];

const CARD_READING_ITEMS: HelpItem[] = [
  { symbol: '♥', name: 'Hearts', text: 'Social, emotions, relationships, allies, rest, morale.' },
  { symbol: '♦', name: 'Diamonds', text: 'Wealth, resources, items, discoveries, bargains.' },
  { symbol: '♣', name: 'Clubs', text: 'Action, labour, physical hazards, conflict, obstacles.' },
  { symbol: '♠', name: 'Spades', text: 'Danger, secrets, decay, enemies, death, bad luck.' },
  { symbol: '2–10', name: 'Intensity', text: '2–4 Minor, 5–7 Moderate, 8–10 Major. A higher rank gives a bigger scale.' },
  { symbol: 'J Q K A', name: 'Big moments', text: 'Jack, Queen and King are story beats. An Ace is a turning point.' },
  { symbol: 'Prompt', name: 'Prompt', text: 'The rank gives an event. The suit gives its focus. Use it as an idea.' },
];

const CARD_DECK_ITEMS: HelpItem[] = [
  { symbol: 'Joker', name: 'Jokers', text: 'With Jokers on, the deck has 54 cards. A joker is a sudden twist.' },
  { symbol: '↻', name: 'Joker reshuffle', text: 'A joker shuffles the discard pile, with the joker, back into the deck.' },
  { symbol: 'K 3/4', name: 'Doom clock', text: 'Kings left counts the Kings in the deck. The last King out is a doom signal.' },
  { symbol: '3', name: 'Line of 3', text: 'Draws three cards: Past, Present, Future.' },
  { symbol: '2', name: 'Action + Subject', text: 'Draws two cards: what happens, then who or what is in it.' },
  { symbol: 'next', name: 'After a spread', text: 'The next draw moves the spread cards onto the discard pile.' },
];

function section(heading: string, items: HelpItem[]): HTMLElement {
  const sec = document.createElement('section');
  const h = document.createElement('h3');
  h.textContent = heading;
  const list = document.createElement('ul');
  list.className = 'rules-help-list';
  for (const item of items) {
    const li = document.createElement('li');
    const symbol = document.createElement('code');
    symbol.textContent = item.symbol;
    const body = document.createElement('div');
    const name = document.createElement('strong');
    name.textContent = item.name;
    const text = document.createElement('p');
    text.textContent = item.text;
    body.append(name, text);
    if (item.where) {
      const where = document.createElement('p');
      where.className = 'rules-help-where';
      where.textContent = item.where;
      body.append(where);
    }
    li.append(symbol, body);
    list.append(li);
  }
  sec.append(h, list);
  return sec;
}

/**
 * Help dialog. 'dice': what the dice rules do and where to switch them on.
 * 'cardOracle': how the card oracle reads a card.
 */
export function createRulesHelp(container: HTMLElement, kind: 'dice' | 'cardOracle' = 'dice'): RulesHelp {
  const dialog = document.createElement('dialog');
  dialog.className = 'rules-help';
  dialog.setAttribute('aria-labelledby', `${kind}-help-title`);

  const header = document.createElement('div');
  header.className = 'history-modal-header';
  const title = document.createElement('h2');
  title.id = `${kind}-help-title`;
  title.textContent = kind === 'dice' ? 'Dice rules' : 'Card oracle';
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'history-modal-close';
  closeBtn.setAttribute('aria-label', 'Close help');
  closeBtn.textContent = '✕';
  header.append(title, closeBtn);

  const body = document.createElement('div');
  body.className = 'rules-help-body';
  if (kind === 'dice') {
    body.append(
      section('Rules', RULE_ITEMS),
      section('Marks in the result', MARK_ITEMS),
      section('On the table', TABLE_ITEMS),
    );
  } else {
    body.append(
      section('Answer', CARD_ANSWER_ITEMS),
      section('Reading', CARD_READING_ITEMS),
      section('Deck and spreads', CARD_DECK_ITEMS),
    );
  }

  dialog.append(header, body);
  container.appendChild(dialog);

  closeBtn.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close(); // backdrop click
  });

  return {
    open() {
      body.scrollTop = 0;
      dialog.showModal();
    },
  };
}
