export type DockView = 'dice' | 'tools';

export interface MobileDockHandlers {
  /** Main button: roll the dice (Dice view) or run the selected tool (Tools view). */
  onMain(): void;
  /** The Dice | Tools switch changed: refresh the main button. */
  onViewChange(): void;
  onClear(): void;
  onHistory(): void;
  onSettings(): void;
}

export interface MobileDock {
  /** Hosts for the picker rows and the notation preview line. */
  pickerContainer: HTMLElement;
  previewEl: HTMLElement;
  /** Host for the solo tools panel (S4). */
  toolsContainer: HTMLElement;
  view(): DockView;
  /** Main button state; `busy` shows the "..." dots in place of the label. */
  update(state: { label: string; busy: boolean; disabled: boolean; hidden: boolean }): void;
  close(): void;
}

const DIE_ICON = `
<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
  <rect x="3" y="3" width="18" height="18" rx="4.5" fill="none" stroke="currentColor" stroke-width="2"/>
  <circle cx="8.3" cy="8.3" r="1.7" fill="currentColor"/>
  <circle cx="15.7" cy="8.3" r="1.7" fill="currentColor"/>
  <circle cx="12" cy="12" r="1.7" fill="currentColor"/>
  <circle cx="8.3" cy="15.7" r="1.7" fill="currentColor"/>
  <circle cx="15.7" cy="15.7" r="1.7" fill="currentColor"/>
</svg>`;

/**
 * Floating dice UI: a popover sheet anchored to the bottom-right with a
 * Dice | Tools switch (dice picker or solo tools), plus a Roll FAB. On mobile a die pill toggles the sheet; on
 * desktop the sheet is always open and the pill is hidden (CSS).
 */
export function createMobileDock(container: HTMLElement, handlers: MobileDockHandlers): MobileDock {
  const backdrop = document.createElement('div');
  backdrop.className = 'dock-backdrop';

  const sheet = document.createElement('div');
  sheet.className = 'dock-sheet';
  const sheetBody = document.createElement('div');
  sheetBody.className = 'dock-sheet-body';
  const header = document.createElement('div');
  header.className = 'dock-header';
  // Dice | Tools switch: the sheet shows one view, so a tool's action button is never below the picker
  const viewSeg = document.createElement('div');
  viewSeg.className = 'picker-seg dock-view-seg';
  viewSeg.setAttribute('role', 'group');
  viewSeg.setAttribute('aria-label', 'Dice or tools');
  const viewBtn = (label: string): HTMLButtonElement => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'picker-seg-btn';
    button.textContent = label;
    viewSeg.appendChild(button);
    return button;
  };
  const diceViewBtn = viewBtn('Dice');
  const toolsViewBtn = viewBtn('Tools');
  const historyBtn = document.createElement('button');
  historyBtn.type = 'button';
  historyBtn.className = 'dock-icon-btn';
  historyBtn.title = 'Roll history';
  historyBtn.setAttribute('aria-label', 'Roll history');
  historyBtn.innerHTML = `
<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <polyline points="1 4 1 10 7 10"/>
  <path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/>
  <polyline points="12 7 12 12 15.5 14"/>
</svg>`;
  const cogBtn = document.createElement('button');
  cogBtn.type = 'button';
  cogBtn.className = 'dock-icon-btn';
  cogBtn.title = 'Settings';
  cogBtn.setAttribute('aria-label', 'Settings');
  cogBtn.innerHTML = `
<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <circle cx="12" cy="12" r="3.2"/>
  <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1-1.55 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.55-1 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34h.09a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.55 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v.09a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.55 1z"/>
</svg>`;
  const headerActions = document.createElement('div');
  headerActions.className = 'dock-actions';
  headerActions.append(historyBtn, cogBtn);
  header.append(viewSeg, headerActions);
  const previewEl = document.createElement('div');
  previewEl.id = 'notation-preview';
  previewEl.setAttribute('aria-live', 'polite');
  const pickerContainer = document.createElement('div');
  pickerContainer.id = 'picker';
  const toolsContainer = document.createElement('div'); // S4 solo tools
  toolsContainer.className = 'dock-tools';
  sheetBody.append(header, previewEl, pickerContainer, toolsContainer);
  const clearBtn = document.createElement('button');
  clearBtn.type = 'button';
  clearBtn.className = 'dock-clear';
  clearBtn.textContent = 'Clear table';

  sheet.append(sheetBody, clearBtn);

  // the dock lives for the whole page session, so a closure variable keeps the last view;
  // the main button follows the view (only the switch changes it, not Clear)
  let view: DockView = 'dice';
  function setView(next: DockView): void {
    view = next;
    const tools = next === 'tools';
    diceViewBtn.classList.toggle('selected', !tools);
    toolsViewBtn.classList.toggle('selected', tools);
    diceViewBtn.setAttribute('aria-pressed', String(!tools));
    toolsViewBtn.setAttribute('aria-pressed', String(tools));
    previewEl.hidden = tools;
    pickerContainer.hidden = tools;
    toolsContainer.hidden = !tools;
    sheet.scrollTop = 0;
  }
  const switchView = (next: DockView): void => {
    setView(next);
    handlers.onViewChange();
  };
  diceViewBtn.addEventListener('click', () => switchView('dice'));
  toolsViewBtn.addEventListener('click', () => switchView('tools'));
  setView('dice');

  const bar = document.createElement('div');
  bar.className = 'dock-bar';

  const rollBtn = document.createElement('button');
  rollBtn.type = 'button';
  rollBtn.className = 'dock-fab dock-roll hidden';
  rollBtn.textContent = 'Roll';

  const pill = document.createElement('button');
  pill.type = 'button';
  pill.className = 'dock-fab dock-pill';
  pill.setAttribute('aria-label', 'Choose dice');
  pill.setAttribute('aria-expanded', 'false');
  pill.innerHTML = `<span class="pill-die">${DIE_ICON}</span><span class="pill-close">✕</span>`;

  bar.append(rollBtn, pill);
  container.append(backdrop, sheet, bar);

  function setOpen(open: boolean): void {
    container.classList.toggle('open', open);
    pill.setAttribute('aria-expanded', String(open));
  }

  pill.addEventListener('click', () => setOpen(!container.classList.contains('open')));
  backdrop.addEventListener('click', () => setOpen(false));
  clearBtn.addEventListener('click', handlers.onClear);
  historyBtn.addEventListener('click', handlers.onHistory);
  cogBtn.addEventListener('click', handlers.onSettings);
  rollBtn.addEventListener('click', () => {
    setOpen(false);
    handlers.onMain();
  });

  return {
    pickerContainer,
    previewEl,
    toolsContainer,
    view: () => view,
    update({ label, busy, disabled, hidden }) {
      rollBtn.disabled = disabled;
      rollBtn.classList.toggle('hidden', hidden);
      rollBtn.setAttribute('aria-label', busy ? `${label}, in progress` : label);
      rollBtn.setAttribute('aria-busy', String(busy));
      if (busy) {
        rollBtn.innerHTML =
          '<span class="roll-dot"></span><span class="roll-dot"></span><span class="roll-dot"></span>';
      } else {
        rollBtn.textContent = label;
      }
    },
    close: () => setOpen(false),
  };
}
