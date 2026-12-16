import { ANSWER_DIE_SET, MODIFIER_DIE_SET } from '../app/tools/toolsController';
import { ANSWER_THRESHOLD, LIKELIHOODS, type Likelihood } from '../core/oracle';
import { getDiceSet } from '../dice/textures';

export type ToolTab = 'coin' | 'card' | 'oracle' | 'oracle2d6';

export interface ToolsPanelHandlers {
  /** The user selected a tab (the main button follows it). */
  onTab(tab: ToolTab): void;
  onReshuffle(): void;
}

export interface ToolsPanel {
  tab(): ToolTab;
  likelihood(): Likelihood;
  update(state: { cardsLeft: number }): void;
}

const TABS: { id: ToolTab; label: string }[] = [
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
  coinPane.append(el('p', 'tools-hint', 'Flip a coin: Angel or Death. Tap the coin to flip it again.'));
  panes.set('coin', coinPane);

  // card
  const cardPane = el('div', 'tools-pane');
  const cardInfo = el('p', 'tools-hint');
  const reshuffleBtn = el('button', 'tools-secondary', 'Reshuffle');
  reshuffleBtn.addEventListener('click', handlers.onReshuffle);
  const cardRow = el('div', 'tools-row tools-card-row');
  cardRow.append(cardInfo, reshuffleBtn);
  cardPane.append(cardRow);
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
    update({ cardsLeft }) {
      cardInfo.textContent =
        cardsLeft === 0
          ? 'No cards left. Reshuffle to draw again.'
          : `${cardsLeft} of 52 cards left. Tap the deck or the button to draw.`;
    },
  };
}
