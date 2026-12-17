import { formatNotation } from '../core/notation';
import { MAX_PRESET_NAME, MAX_PRESETS, type PresetStore } from '../core/presets';
import { advantageRequest, dieMax, normalizeRules } from '../core/rules';
import { createRulesHelp } from './rulesHelp';
import {
  REQUEST_DIE_TYPES,
  type RequestDieType,
  type RollRequest,
  type TermRules,
} from '../core/types';

/** Die silhouettes shown before each row label (16×16, stroke = currentColor). */
const DIE_GLYPHS: Record<RequestDieType, string> = {
  d4: '<polygon points="8,2.2 14,13.4 2,13.4"/>',
  d6: '<rect x="3" y="3" width="10" height="10" rx="1.8"/>',
  d8: '<polygon points="8,1.5 14.5,8 8,14.5 1.5,8"/>',
  d10: '<polygon points="8,1.5 13.6,6.8 8,14.5 2.4,6.8"/>',
  d12: '<polygon points="8,1.9 14.2,6.4 11.8,13.7 4.2,13.7 1.8,6.4"/>',
  d20: '<polygon points="8,1.2 13.9,4.6 13.9,11.4 8,14.8 2.1,11.4 2.1,4.6"/>',
  d100:
    '<polygon points="5.6,2.5 10.4,7 5.6,13.5 0.8,7"/>' +
    '<polygon points="11.2,4.5 15.2,8.2 11.2,13.5 7.2,8.2"/>',
};

function glyphFor(type: RequestDieType): string {
  return `<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" aria-hidden="true">${DIE_GLYPHS[type]}</svg>`;
}

/** Sliders icon for the per-row rules button. */
const RULES_ICON =
  '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true">' +
  '<line x1="2" y1="4.5" x2="14" y2="4.5"/><line x1="2" y1="11.5" x2="14" y2="11.5"/>' +
  '<circle cx="10.5" cy="4.5" r="1.8" fill="var(--card)"/><circle cx="5.5" cy="11.5" r="1.8" fill="var(--card)"/></svg>';

const MAX_PHYSICAL_DICE = 20;
const MODIFIER_RANGE = 20;

export interface Picker {
  getRequest(): RollRequest;
  reset(): void;
}

export interface PickerOptions {
  presets: PresetStore;
  /** Roll this request at once (Adv / Dis buttons). */
  onQuickRoll(request: RollRequest): void;
}

function physicalCount(counts: Partial<Record<RequestDieType, number>>): number {
  return REQUEST_DIE_TYPES.reduce(
    (sum, type) => sum + (counts[type] ?? 0) * (type === 'd100' ? 2 : 1),
    0,
  );
}

function button(className: string, text: string): HTMLButtonElement {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = className;
  el.textContent = text;
  return el;
}

/** A labelled on/off switch, same look as the settings modal. */
function toggle(
  label: string,
  onChange: (on: boolean) => void,
): { row: HTMLElement; input: HTMLInputElement } {
  const row = document.createElement('label');
  row.className = 'settings-toggle picker-rule-toggle';
  const text = document.createElement('span');
  text.textContent = label;
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.setAttribute('role', 'switch');
  input.addEventListener('change', () => onChange(input.checked));
  row.append(text, input);
  return { row, input };
}

/** − value + control. */
function stepper(onStep: (delta: number) => void): { el: HTMLElement; value: HTMLElement } {
  const el = document.createElement('span');
  el.className = 'picker-rule-stepper';
  const minus = button('step', '−');
  const value = document.createElement('span');
  value.className = 'picker-count';
  const plus = button('step', '+');
  minus.addEventListener('click', () => onStep(-1));
  plus.addEventListener('click', () => onStep(1));
  el.append(minus, value, plus);
  return { el, value };
}

export function createPicker(
  container: HTMLElement,
  preview: HTMLElement,
  onChange: () => void,
  options: PickerOptions,
): Picker {
  const counts: Partial<Record<RequestDieType, number>> = {};
  const modifiers: Partial<Record<RequestDieType, number>> = {};
  const rules: Partial<Record<RequestDieType, TermRules>> = {};
  let expanded: RequestDieType | null = null;

  const countEls = new Map<RequestDieType, HTMLElement>();
  const modInputs = new Map<RequestDieType, HTMLInputElement>();
  const rowEls = new Map<RequestDieType, HTMLElement>();
  const syncers: (() => void)[] = [];

  function currentRequest(): RollRequest {
    const active: Partial<Record<RequestDieType, TermRules>> = {};
    for (const type of REQUEST_DIE_TYPES) {
      const r = normalizeRules(type, rules[type]);
      if (r) active[type] = r;
    }
    return {
      counts: { ...counts },
      modifiers: { ...modifiers },
      ...(Object.keys(active).length > 0 ? { rules: active } : {}),
    };
  }

  function update(): void {
    for (const [type, el] of countEls) el.textContent = String(counts[type] ?? 0);
    for (const [type, input] of modInputs) input.value = String(modifiers[type] ?? 0);
    for (const [type, row] of rowEls) row.classList.toggle('active', (counts[type] ?? 0) > 0);
    for (const sync of syncers) sync();
    const notation = formatNotation(currentRequest());
    preview.textContent = notation || 'Select dice to roll';
    onChange();
  }

  // --- Adv / Dis quick rolls ---
  const quick = document.createElement('div');
  quick.className = 'picker-quick';
  const advBtn = button('picker-quick-btn', 'Adv');
  advBtn.title = 'Advantage: 2d20, keep highest';
  const disBtn = button('picker-quick-btn', 'Dis');
  disBtn.title = 'Disadvantage: 2d20, keep lowest';
  advBtn.addEventListener('click', () =>
    options.onQuickRoll(advantageRequest('advantage', modifiers.d20 ?? 0)),
  );
  disBtn.addEventListener('click', () =>
    options.onQuickRoll(advantageRequest('disadvantage', modifiers.d20 ?? 0)),
  );
  const helpBtn = button('picker-help-btn', '?');
  helpBtn.title = 'Dice rules help';
  helpBtn.setAttribute('aria-label', 'Dice rules help');
  const rulesHelp = createRulesHelp(document.body);
  helpBtn.addEventListener('click', () => rulesHelp.open());
  quick.append(advBtn, disBtn, helpBtn);
  container.appendChild(quick);

  // --- die rows ---
  for (const type of REQUEST_DIE_TYPES) {
    const row = document.createElement('div');
    row.className = 'picker-row';
    rowEls.set(type, row);

    const name = document.createElement('span');
    name.className = 'picker-label';
    name.innerHTML = `${glyphFor(type)}<span>${type}</span>`;

    const rulesBtn = document.createElement('button');
    rulesBtn.type = 'button';
    rulesBtn.className = 'picker-rules-btn';
    rulesBtn.innerHTML = RULES_ICON;
    rulesBtn.title = `${type} rules`;
    rulesBtn.setAttribute('aria-label', `${type} rules`);
    rulesBtn.addEventListener('click', () => {
      expanded = expanded === type ? null : type;
      update();
    });

    const minus = button('step', '−');
    const count = document.createElement('span');
    count.className = 'picker-count';
    countEls.set(type, count);
    const plus = button('step', '+');

    const step = (delta: number): void => {
      const next = Math.max(0, (counts[type] ?? 0) + delta);
      const nextCounts = { ...counts, [type]: next };
      if (physicalCount(nextCounts) > MAX_PHYSICAL_DICE) return;
      counts[type] = next;
      update();
    };
    minus.addEventListener('click', () => step(-1));
    plus.addEventListener('click', () => step(1));

    const mod = document.createElement('input');
    mod.type = 'number';
    mod.inputMode = 'numeric';
    mod.className = 'picker-mod-input';
    mod.min = String(-MODIFIER_RANGE);
    mod.max = String(MODIFIER_RANGE);
    mod.title = `${type} modifier`;
    mod.addEventListener('change', () => {
      const parsed = Number.parseInt(mod.value, 10);
      modifiers[type] = Number.isNaN(parsed)
        ? 0
        : Math.max(-MODIFIER_RANGE, Math.min(MODIFIER_RANGE, parsed));
      update();
    });
    modInputs.set(type, mod);

    row.append(name, rulesBtn, minus, count, plus, mod);
    container.appendChild(row);

    const panel = buildRulesPanel(type);
    container.appendChild(panel);
    syncers.push(() => {
      const open = expanded === type;
      panel.hidden = !open;
      rulesBtn.classList.toggle('open', open);
      rulesBtn.setAttribute('aria-expanded', String(open));
      rulesBtn.classList.toggle('has-rules', normalizeRules(type, rules[type]) !== undefined);
    });
  }

  /** Expanded rule options for one die type. */
  function buildRulesPanel(type: RequestDieType): HTMLElement {
    const panel = document.createElement('div');
    panel.className = 'picker-rules';
    const get = (): TermRules => (rules[type] ??= {});

    // keep: off / highest N / lowest N
    const keepLine = document.createElement('div');
    keepLine.className = 'picker-rule-line';
    const keepLabel = document.createElement('span');
    keepLabel.textContent = 'Keep';
    const seg = document.createElement('span');
    seg.className = 'picker-seg';
    const modes = [
      { label: 'Off', mode: null },
      { label: 'High', mode: 'highest' },
      { label: 'Low', mode: 'lowest' },
    ] as const;
    const segBtns = modes.map(({ label, mode }) => {
      const b = button('picker-seg-btn', label);
      b.addEventListener('click', () => {
        const r = get();
        if (mode === null) delete r.keep;
        else r.keep = { mode, count: r.keep?.count ?? Math.max(1, (counts[type] ?? 0) - 1) };
        update();
      });
      seg.appendChild(b);
      return b;
    });
    const keepStep = stepper((delta) => {
      const keep = get().keep;
      if (!keep) return;
      keep.count = Math.max(1, Math.min(MAX_PHYSICAL_DICE, keep.count + delta));
      update();
    });
    keepLine.append(keepLabel, seg, keepStep.el);
    panel.appendChild(keepLine);

    // explode and reroll 1s do not apply to d100
    const explode = toggle('Exploding', (on) => {
      get().explode = on;
      update();
    });
    const rerollOnes = toggle('Reroll 1s', (on) => {
      get().rerollOnes = on;
      update();
    });
    if (type !== 'd100') panel.append(explode.row, rerollOnes.row);

    // success pool: off, or a target value
    const pool = toggle('Success pool', (on) => {
      if (on) get().successTarget = Math.ceil(dieMax(type) * 0.75);
      else delete get().successTarget;
      update();
    });
    const targetLine = document.createElement('div');
    targetLine.className = 'picker-rule-line';
    const targetLabel = document.createElement('span');
    targetLabel.textContent = 'Success at ≥';
    const targetStep = stepper((delta) => {
      const r = get();
      if (r.successTarget === undefined) return;
      r.successTarget = Math.max(1, Math.min(dieMax(type), r.successTarget + delta));
      update();
    });
    targetLine.append(targetLabel, targetStep.el);
    panel.append(pool.row, targetLine);

    syncers.push(() => {
      const r = rules[type] ?? {};
      segBtns.forEach((b, i) => {
        const on = (r.keep?.mode ?? null) === modes[i]!.mode;
        b.classList.toggle('selected', on);
        b.setAttribute('aria-pressed', String(on));
      });
      keepStep.el.hidden = !r.keep;
      keepStep.value.textContent = String(r.keep?.count ?? '');
      explode.input.checked = !!r.explode;
      rerollOnes.input.checked = !!r.rerollOnes;
      pool.input.checked = r.successTarget !== undefined;
      targetLine.hidden = r.successTarget === undefined;
      targetStep.value.textContent = String(r.successTarget ?? '');
    });
    return panel;
  }

  // --- presets ---
  const presetSection = document.createElement('div');
  presetSection.className = 'picker-presets';
  const chips = document.createElement('div');
  chips.className = 'preset-chips';
  const saveLine = document.createElement('div');
  saveLine.className = 'preset-save';
  const nameInput = document.createElement('input');
  nameInput.type = 'text';
  nameInput.className = 'preset-name';
  nameInput.placeholder = 'Preset name';
  nameInput.maxLength = MAX_PRESET_NAME;
  nameInput.setAttribute('aria-label', 'Preset name');
  const saveBtn = button('settings-btn preset-save-btn', 'Save');
  const hint = document.createElement('div');
  hint.className = 'preset-hint';
  saveLine.append(nameInput, saveBtn);
  presetSection.append(chips, saveLine, hint);
  container.appendChild(presetSection);

  function renderPresets(): void {
    chips.innerHTML = '';
    for (const preset of options.presets.list()) {
      const chip = document.createElement('span');
      chip.className = 'preset-chip';
      const load = button('preset-load', preset.name);
      load.title = `Load ${formatNotation(preset.request)}`;
      load.addEventListener('click', () => loadRequest(preset.request));
      const del = button('preset-del', '✕');
      del.setAttribute('aria-label', `Delete preset ${preset.name}`);
      del.addEventListener('click', () => {
        options.presets.remove(preset.name);
        renderPresets();
      });
      chip.append(load, del);
      chips.appendChild(chip);
    }
    chips.hidden = options.presets.list().length === 0;
  }

  function savePreset(): void {
    const name = nameInput.value.trim();
    if (!name) {
      hint.textContent = 'Type a name first.';
    } else if (physicalCount(counts) === 0) {
      hint.textContent = 'Pick dice first.';
    } else if (!options.presets.add(name, currentRequest())) {
      hint.textContent = `Limit is ${MAX_PRESETS} presets. Delete one first.`;
    } else {
      hint.textContent = '';
      nameInput.value = '';
      renderPresets();
    }
  }
  saveBtn.addEventListener('click', savePreset);
  nameInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') savePreset();
  });

  /** Replace the whole picker state (counts, modifiers, rules). Does not roll. */
  function loadRequest(req: RollRequest): void {
    for (const type of REQUEST_DIE_TYPES) {
      counts[type] = req.counts[type] ?? 0;
      modifiers[type] = req.modifiers[type] ?? 0;
      const r = req.rules?.[type];
      if (r) rules[type] = structuredClone(r);
      else delete rules[type];
    }
    expanded = null;
    hint.textContent = '';
    update();
  }

  renderPresets();
  update();

  return {
    getRequest: currentRequest,
    reset() {
      loadRequest({ counts: {}, modifiers: {} });
    },
  };
}
