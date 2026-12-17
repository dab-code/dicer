import { normalizeRules } from '../core/rules';
import { REQUEST_DIE_TYPES, type DieResult, type RollResult } from '../core/types';

export interface Toast {
  show(result: RollResult): void;
  hide(): void;
}

/**
 * Result popup sliding in from the top. Stays visible until the next roll
 * starts (main.ts calls hide()) or the user dismisses it.
 */
export function createToast(container: HTMLElement): Toast {
  const el = document.createElement('div');
  el.className = 'toast';
  const body = document.createElement('div');
  body.className = 'toast-body';
  const total = document.createElement('div');
  total.className = 'toast-total';
  const meta = document.createElement('div');
  meta.className = 'toast-meta';
  const notation = document.createElement('span');
  notation.className = 'toast-notation';
  const detail = document.createElement('span');
  detail.className = 'toast-detail';
  meta.append(notation, detail);
  const lines = document.createElement('div');
  lines.className = 'toast-lines';
  body.append(total, lines, meta);
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'toast-close';
  closeBtn.setAttribute('aria-label', 'Dismiss result');
  closeBtn.textContent = '✕';
  el.append(body, closeBtn);
  container.appendChild(el);

  const hide = (): void => el.classList.remove('visible');
  closeBtn.addEventListener('click', hide);

  return {
    show(result) {
      const { request, successes } = result;
      const rolled = REQUEST_DIE_TYPES.filter((t) => (request.counts[t] ?? 0) > 0);
      const isPool = (t: (typeof rolled)[number]): boolean =>
        normalizeRules(t, request.rules?.[t])?.successTarget !== undefined;
      // a roll with only pool terms has no total: show the success count instead
      const poolOnly = successes !== undefined && rolled.every(isPool);
      total.textContent = result.text ?? String(poolOnly ? successes : result.total);
      el.classList.toggle('toast-tool', result.text !== undefined); // S4 tool result
      // card oracle: stacked lines in place of the one-line text
      el.classList.toggle('toast-oracle', result.lines !== undefined);
      total.hidden = result.lines !== undefined;
      lines.hidden = result.lines === undefined;
      lines.replaceChildren(
        ...(result.lines ?? []).map(({ label, text, big }) => {
          const line = document.createElement('div');
          line.className = big ? 'toast-line toast-line-big' : 'toast-line';
          if (label) {
            const l = document.createElement('span');
            l.className = 'toast-line-label';
            l.textContent = `${label}: `;
            line.append(l);
          }
          line.append(text);
          return line;
        }),
      );
      notation.textContent = result.notation;

      detail.replaceChildren();
      result.dice.forEach((d, i) => {
        if (i > 0) detail.append(' · ');
        detail.append(dieChip(d));
      });
      // pool terms add no modifier
      const mod = rolled.reduce((sum, t) => sum + (isPool(t) ? 0 : request.modifiers[t] ?? 0), 0);
      if (mod !== 0) detail.append(mod > 0 ? `  +${mod}` : `  −${-mod}`);
      if (successes !== undefined) {
        const s = document.createElement('span');
        s.className = 'result-successes';
        s.textContent = `  ${successes} ${successes === 1 ? 'success' : 'successes'}`;
        detail.append(s);
      }

      el.classList.remove('visible');
      void el.offsetWidth; // restart the slide-in transition
      el.classList.add('visible');
    },
    hide,
  };
}

/** One die value: dropped dice are struck through, ! = exploded, ↻ = rerolled. */
function dieChip(d: DieResult): HTMLElement {
  const el = document.createElement('span');
  el.className = 'result-die';
  el.classList.toggle('dropped', !!d.dropped);
  el.classList.toggle('success', !!d.success);
  el.textContent = d.parts
    ? `${d.parts.tens === 0 ? '00' : d.parts.tens}+${d.parts.units}`
    : String(d.value);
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
