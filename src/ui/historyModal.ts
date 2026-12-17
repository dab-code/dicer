import type { HistoryStore } from '../core/history';
import { normalizeRules } from '../core/rules';
import { REQUEST_DIE_TYPES, type DieResult } from '../core/types';

export interface HistoryModal {
  open(): void;
  refresh(): void;
}

/** Roll log in a centered modal dialog with its own clear action. */
export function createHistoryModal(container: HTMLElement, history: HistoryStore): HistoryModal {
  const dialog = document.createElement('dialog');
  dialog.className = 'history-modal';

  const header = document.createElement('div');
  header.className = 'history-modal-header';
  const title = document.createElement('h2');
  title.textContent = 'History';
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'history-modal-close';
  closeBtn.setAttribute('aria-label', 'Close history');
  closeBtn.textContent = '✕';
  header.append(title, closeBtn);

  const list = document.createElement('div');
  list.className = 'history-list';

  const clearBtn = document.createElement('button');
  clearBtn.type = 'button';
  clearBtn.className = 'history-clear';
  clearBtn.textContent = 'Clear history';

  dialog.append(header, list, clearBtn);
  container.appendChild(dialog);

  closeBtn.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close(); // backdrop click
  });
  clearBtn.addEventListener('click', () => {
    history.clear();
    refresh();
  });

  function refresh(): void {
    list.innerHTML = '';
    const entries = history.list();
    clearBtn.hidden = entries.length === 0;
    if (entries.length === 0) {
      const p = document.createElement('p');
      p.className = 'history-empty';
      p.textContent = 'No rolls yet.';
      list.appendChild(p);
      return;
    }
    for (const entry of entries) {
      const row = document.createElement('div');
      row.className = 'history-entry';

      const info = document.createElement('div');
      info.className = 'history-entry-info';
      const notation = document.createElement('span');
      notation.className = 'history-notation';
      notation.textContent = entry.notation;
      const values = document.createElement('span');
      values.className = 'history-values';
      entry.dice.forEach((d, i) => {
        if (i > 0) values.append(' · ');
        values.append(dieChip(d));
      });
      const { request, successes } = entry;
      if (successes !== undefined) {
        const s = document.createElement('span');
        s.className = 'result-successes';
        s.textContent = `  ${successes} ${successes === 1 ? 'success' : 'successes'}`;
        values.append(s);
      }
      // a roll with only pool terms has no total: show the success count instead
      const poolOnly =
        successes !== undefined &&
        REQUEST_DIE_TYPES.filter((t) => (request.counts[t] ?? 0) > 0).every(
          (t) => normalizeRules(t, request.rules?.[t])?.successTarget !== undefined,
        );
      info.append(notation, values);

      const right = document.createElement('div');
      right.className = 'history-entry-right';
      const total = document.createElement('span');
      total.className = 'history-total';
      total.textContent = entry.text ?? String(poolOnly ? successes : entry.total);
      total.classList.toggle('history-text', entry.text !== undefined); // S4 tool result
      const time = document.createElement('span');
      time.className = 'history-time';
      time.textContent = new Date(entry.timestamp).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });
      right.append(total, time);

      row.append(info, right);
      list.appendChild(row);
    }
  }

  refresh();

  return {
    open() {
      refresh();
      dialog.showModal();
    },
    refresh,
  };
}

/** One die value: dropped dice are struck through, ! = exploded, ↻ = rerolled. */
function dieChip(d: DieResult): HTMLElement {
  const el = document.createElement('span');
  el.className = 'result-die';
  el.classList.toggle('dropped', !!d.dropped);
  el.classList.toggle('success', !!d.success);
  el.textContent = String(d.value);
  if (d.exploded) el.append(mark('!', 'exploded'));
  if (d.rerolled) el.append(mark('↻', 'rerolled'));
  return el;
}

function mark(sign: string, title: string): HTMLElement {
  const el = document.createElement('span');
  el.className = 'result-mark';
  el.textContent = sign;
  el.title = title;
  return el;
}
