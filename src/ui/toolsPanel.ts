import { ANSWER_DIE_SET, MODIFIER_DIE_SET } from '../app/tools/toolsController';
import {
  ANSWER_METHODS,
  deckHasJokers,
  SPREAD_IDS,
  SPREADS,
  trackerText,
  type AnswerMethod,
  type CardOracleSettings,
} from '../core/cardOracle';
import type { Card } from '../core/deck';
import { ANSWER_THRESHOLD, LIKELIHOODS, type Likelihood } from '../core/oracle';
import { getDiceSet } from '../dice/textures';
import { createRulesHelp } from './rulesHelp';

export type ToolTab = 'coin' | 'card' | 'oracle' | 'oracle2d6';

export interface ToolsPanelHandlers {
  /** The user selected a tab (the main button follows it). */
  onTab(tab: ToolTab): void;
  onReshuffle(): void;
  /** Card oracle settings at start. */
  oracle: CardOracleSettings;
  /** The user changed a card oracle setting. */
  onOracle(next: CardOracleSettings): void;
}

export interface ToolsPanel {
  tab(): ToolTab;
  likelihood(): Likelihood;
  /** `cards`: the draw pile. */
  update(state: { cards: readonly Card[] }): void;
}

const TABS: { id: ToolTab; label: string }[] = [
  { id: 'coin', label: 'Coin' },
  { id: 'card', label: 'Card' },
  { id: 'oracle', label: 'Oracle' },
  { id: 'oracle2d6', label: '2d6' },
];

const METHOD_LABEL: Record<AnswerMethod, string> = { colour: 'Colour', highLow: 'High / Low' };

const LIKELIHOOD_LABEL: Record<Likelihood, string> = {
  unlikely: 'Unlikely',
  even: 'Even',
  likely: 'Likely',
};

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text = '',
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  if (node instanceof HTMLButtonElement) node.type = 'button';
  return node;
}

/** A labelled on/off switch (same look as the settings switches). */
function toggle(label: string, checked: boolean, onChange: (on: boolean) => void): HTMLLabelElement {
  const row = el('label', 'settings-toggle');
  const input = el('input', '');
  input.type = 'checkbox';
  input.setAttribute('role', 'switch');
  input.setAttribute('aria-label', label);
  input.checked = checked;
  input.addEventListener('change', () => onChange(input.checked));
  row.append(el('span', '', label), input);
  return row;
}

/** Segmented control: one pressed button. Returns the group and a function to show the value. */
function segmented<T extends string>(
  label: string,
  ids: readonly T[],
  text: (id: T) => string,
  onPick: (id: T) => void,
): { group: HTMLElement; show(id: T): void } {
  const group = el('div', 'picker-seg oracle-seg');
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', label);
  const buttons = ids.map((id) => {
    const button = el('button', 'picker-seg-btn', text(id));
    button.addEventListener('click', () => onPick(id));
    group.append(button);
    return button;
  });
  return {
    group,
    show(value) {
      ids.forEach((id, i) => {
        buttons[i]!.classList.toggle('selected', id === value);
        buttons[i]!.setAttribute('aria-pressed', String(id === value));
      });
    },
  };
}

/**
 * Tools view of the dock sheet: tabs and the selected tool's controls. The
 * tool's action is the dock's main button (it follows the selected tab).
 */
export function createToolsPanel(container: HTMLElement, handlers: ToolsPanelHandlers): ToolsPanel {
  const body = el('div', 'tools-body');

  const tabRow = el('div', 'tools-tabs');
  const panes = new Map<ToolTab, HTMLElement>();
  const tabButtons = new Map<ToolTab, HTMLButtonElement>();
  let tab: ToolTab = 'coin';
  let likelihood: Likelihood = 'even';

  function showTab(next: ToolTab): void {
    tab = next;
    for (const [id, button] of tabButtons) {
      button.classList.toggle('selected', id === tab);
      button.setAttribute('aria-pressed', String(id === tab));
    }
    for (const [id, pane] of panes) pane.hidden = id !== tab;
  }

  for (const { id, label } of TABS) {
    const button = el('button', 'tools-tab', label);
    button.addEventListener('click', () => {
      showTab(id);
      handlers.onTab(id);
    });
    tabButtons.set(id, button);
    tabRow.appendChild(button);
  }

  // coin
  const coinPane = el('div', 'tools-pane');
  coinPane.append(el('p', 'tools-hint', 'Flip a coin: Life or Death. Tap the coin to flip it again.'));
  panes.set('coin', coinPane);

  // card
  const cardPane = el('div', 'tools-pane');
  const cardInfo = el('p', 'tools-hint');
  const reshuffleBtn = el('button', 'tools-secondary', 'Reshuffle');
  reshuffleBtn.addEventListener('click', handlers.onReshuffle);
  const cardRow = el('div', 'tools-row tools-card-row');
  cardRow.append(cardInfo, reshuffleBtn);

  // card oracle: one switch; its options show only when it is on
  let oracle = handlers.oracle;
  let deckCards: readonly Card[] = [];
  const oracleRow = el('div', 'tools-row oracle-row');
  const helpBtn = el('button', 'picker-help-btn', '?');
  helpBtn.setAttribute('aria-label', 'Card oracle help');
  helpBtn.title = 'Card oracle help';
  const help = createRulesHelp(document.body, 'cardOracle');
  helpBtn.addEventListener('click', () => help.open());
  const options = el('div', 'oracle-options');
  const method = segmented('Answer method', ANSWER_METHODS, (id) => METHOD_LABEL[id], (id) => setOracle({ method: id }));
  const spread = segmented('Spread', SPREAD_IDS, (id) => SPREADS[id].label, (id) => setOracle({ spread: id }));
  const switches = el('div', 'tools-row oracle-switches');
  switches.append(
    toggle('Prompt', oracle.prompt, (on) => setOracle({ prompt: on })),
    toggle('Jokers', oracle.jokers, (on) => setOracle({ jokers: on })),
  );
  const tracker = el('p', 'tools-hint');
  options.append(method.group, spread.group, switches, tracker);
  oracleRow.append(
    toggle('Oracle', oracle.enabled, (on) => setOracle({ enabled: on })),
    helpBtn,
  );
  cardPane.append(cardRow, oracleRow, options);

  function showCard(): void {
    const jokers = deckHasJokers(oracle);
    const total = jokers ? 54 : 52;
    cardInfo.textContent =
      deckCards.length === 0
        ? 'No cards left. Reshuffle to draw again.'
        : `${deckCards.length} of ${total} cards left. Tap the deck or the button to draw.`;
    options.hidden = !oracle.enabled;
    method.show(oracle.method);
    spread.show(oracle.spread);
    tracker.textContent = `${trackerText(deckCards, jokers)}. Jokers on or off reshuffles the deck.`;
  }

  function setOracle(change: Partial<CardOracleSettings>): void {
    oracle = { ...oracle, ...change };
    handlers.onOracle(oracle);
    showCard();
  }
  panes.set('card', cardPane);

  // simple oracle
  const oraclePane = el('div', 'tools-pane');
  oraclePane.append(
    el('p', 'tools-hint', 'Ask a yes/no question. 1d6: 1 No, and… · 2 No · 3 No, but… · 4 Yes, but… · 5 Yes · 6 Yes, and…'),
  );
  panes.set('oracle', oraclePane);

  // 2d6 oracle
  const o2Pane = el('div', 'tools-pane');
  const segRow = el('div', 'tools-seg');
  const segButtons = new Map<Likelihood, HTMLButtonElement>();
  const answerHint = el('p', 'tools-hint');
  const dot = (setId: string): string =>
    `<span class="tools-dot" style="background:${getDiceSet(setId).base}"></span>`;
  function setLikelihood(next: Likelihood): void {
    likelihood = next;
    for (const [id, button] of segButtons) {
      button.classList.toggle('selected', id === next);
      button.setAttribute('aria-pressed', String(id === next));
    }
    answerHint.innerHTML =
      `${dot(ANSWER_DIE_SET)}Orange = answer: yes on ${ANSWER_THRESHOLD[next]}+<br>` +
      `${dot(MODIFIER_DIE_SET)}Blue = modifier: 1 but, 6 and`;
  }
  for (const id of LIKELIHOODS) {
    const button = el('button', 'tools-seg-btn', LIKELIHOOD_LABEL[id]);
    button.addEventListener('click', () => setLikelihood(id));
    segButtons.set(id, button);
    segRow.appendChild(button);
  }
  o2Pane.append(segRow, answerHint);
  panes.set('oracle2d6', o2Pane);

  body.append(tabRow, coinPane, cardPane, oraclePane, o2Pane);
  container.append(body);
  setLikelihood('even');
  showTab('coin');

  return {
    tab: () => tab,
    likelihood: () => likelihood,
    update({ cards }) {
      deckCards = cards;
      showCard();
    },
  };
}
