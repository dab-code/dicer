import { ANSWER_DIE_SET, MODIFIER_DIE_SET } from '../app/tools/toolsController';
import { ANSWER_THRESHOLD, LIKELIHOODS, type Likelihood } from '../core/oracle';
import { getDiceSet } from '../dice/textures';

export interface ToolsPanelHandlers {
  onCoin(): void;
  onDraw(): void;
  onReshuffle(): void;
  onOracle(): void;
  onOracle2d6(likelihood: Likelihood): void;
}

export interface ToolsPanel {
  update(state: { busy: boolean; cardsLeft: number }): void;
}

type Tab = 'coin' | 'card' | 'oracle' | 'oracle2d6';

const TABS: { id: Tab; label: string }[] = [
  { id: 'coin', label: 'Coin' },
  { id: 'card', label: 'Card' },
  { id: 'oracle', label: 'Oracle' },
  { id: 'oracle2d6', label: '2d6' },
];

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

/** Collapsible "Tools" section in the dock sheet: coin, card, two oracles. */
export function createToolsPanel(container: HTMLElement, handlers: ToolsPanelHandlers): ToolsPanel {
  const toggle = el('button', 'tools-toggle', 'Tools');
  toggle.setAttribute('aria-expanded', 'false');
  const body = el('div', 'tools-body');
  body.hidden = true;
  toggle.addEventListener('click', () => {
    body.hidden = !body.hidden;
    toggle.setAttribute('aria-expanded', String(!body.hidden));
  });

  const tabRow = el('div', 'tools-tabs');
  const panes = new Map<Tab, HTMLElement>();
  const tabButtons = new Map<Tab, HTMLButtonElement>();
  let tab: Tab = 'coin';
  let likelihood: Likelihood = 'even';

  function showTab(next: Tab): void {
    tab = next;
    for (const [id, button] of tabButtons) button.classList.toggle('selected', id === tab);
    for (const [id, pane] of panes) pane.hidden = id !== tab;
  }

  for (const { id, label } of TABS) {
    const button = el('button', 'tools-tab', label);
    button.addEventListener('click', () => showTab(id));
    tabButtons.set(id, button);
    tabRow.appendChild(button);
  }

  const actions: HTMLButtonElement[] = [];
  function action(label: string, onClick: () => void): HTMLButtonElement {
    const button = el('button', 'tools-action', label);
    button.addEventListener('click', onClick);
    actions.push(button);
    return button;
  }

  // coin
  const coinPane = el('div', 'tools-pane');
  coinPane.append(el('p', 'tools-hint', 'Flip a coin on the table.'), action('Flip coin', handlers.onCoin));
  panes.set('coin', coinPane);

  // card
  const cardPane = el('div', 'tools-pane');
  const cardInfo = el('p', 'tools-hint');
  const drawBtn = action('Draw card', handlers.onDraw);
  const reshuffleBtn = el('button', 'tools-secondary', 'Reshuffle');
  reshuffleBtn.addEventListener('click', handlers.onReshuffle);
  const cardRow = el('div', 'tools-row');
  cardRow.append(drawBtn, reshuffleBtn);
  cardPane.append(cardInfo, cardRow);
  panes.set('card', cardPane);

  // simple oracle
  const oraclePane = el('div', 'tools-pane');
  oraclePane.append(
    el('p', 'tools-hint', 'Ask a yes/no question. 1d6: 1 No, and… · 2 No · 3 No, but… · 4 Yes, but… · 5 Yes · 6 Yes, and…'),
    action('Ask (1d6)', handlers.onOracle),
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
    for (const [id, button] of segButtons) button.classList.toggle('selected', id === next);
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
  o2Pane.append(segRow, answerHint, action('Ask (2d6)', () => handlers.onOracle2d6(likelihood)));
  panes.set('oracle2d6', o2Pane);

  body.append(tabRow, coinPane, cardPane, oraclePane, o2Pane);
  container.append(toggle, body);
  setLikelihood('even');
  showTab('coin');

  return {
    update({ busy, cardsLeft }) {
      for (const button of actions) button.disabled = busy;
      const empty = cardsLeft === 0;
      drawBtn.disabled = busy || empty;
      drawBtn.textContent = empty ? 'Deck empty' : 'Draw card';
      cardInfo.textContent = empty
        ? 'No cards left. Reshuffle to draw again.'
        : `${cardsLeft} of 52 cards left.`;
    },
  };
}
