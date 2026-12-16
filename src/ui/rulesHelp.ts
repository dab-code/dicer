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

/** Help dialog: what the dice rules do and where to switch them on. */
export function createRulesHelp(container: HTMLElement): RulesHelp {
  const dialog = document.createElement('dialog');
  dialog.className = 'rules-help';
  dialog.setAttribute('aria-labelledby', 'rules-help-title');

  const header = document.createElement('div');
  header.className = 'history-modal-header';
  const title = document.createElement('h2');
  title.id = 'rules-help-title';
  title.textContent = 'Dice rules';
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'history-modal-close';
  closeBtn.setAttribute('aria-label', 'Close help');
  closeBtn.textContent = '✕';
  header.append(title, closeBtn);

  const body = document.createElement('div');
  body.className = 'rules-help-body';
  body.append(
    section('Rules', RULE_ITEMS),
    section('Marks in the result', MARK_ITEMS),
    section('On the table', TABLE_ITEMS),
  );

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
