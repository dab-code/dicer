import {
  DICE_SETS,
  DICE_MATERIALS,
  DEFAULT_SET_ID,
  DEFAULT_MATERIAL_ID,
  getDiceSet,
  getDiceMaterial,
} from '../dice/textures';
import { setActiveDiceMaterial } from '../dice/diceFactory';

const KEY = 'dicer3d.diceset';
const MATERIAL_KEY = 'dicer3d.dicematerial';

export function loadDiceMaterialId(): string {
  try {
    return getDiceMaterial(window.localStorage.getItem(MATERIAL_KEY) ?? DEFAULT_MATERIAL_ID).id;
  } catch {
    return DEFAULT_MATERIAL_ID;
  }
}

export function loadDiceSetId(): string {
  try {
    return getDiceSet(window.localStorage.getItem(KEY) ?? DEFAULT_SET_ID).id;
  } catch {
    return DEFAULT_SET_ID;
  }
}

/** Grid of colorway swatches (used in the settings modal); choice persists. */
export function buildDiceSetGrid(
  container: HTMLElement,
  initialId: string,
  onChange: (setId: string) => void,
): void {
  let currentSetId = initialId;
  const grid = document.createElement('div');
  grid.className = 'swatch-grid';

  const swatches = new Map<string, HTMLButtonElement>();
  for (const set of DICE_SETS) {
    const swatch = document.createElement('button');
    swatch.type = 'button';
    swatch.className = 'dice-swatch';
    swatch.style.setProperty('--swatch', set.base);
    swatch.title = set.name;
    swatch.setAttribute('aria-label', `${set.name} dice`);
    swatch.addEventListener('click', () => {
      select(set.id);
      onChange(set.id);
    });
    swatches.set(set.id, swatch);
    grid.appendChild(swatch);
  }

  function select(id: string): void {
    currentSetId = id;
    for (const [setId, el] of swatches) el.classList.toggle('selected', setId === id);
    try {
      window.localStorage.setItem(KEY, id);
    } catch {
      // persistence is best-effort
    }
  }

  select(initialId);
  container.appendChild(grid);

  // finish row: combines with any colour set; applies through the same callback
  const row = document.createElement('div');
  row.className = 'material-row';
  const chips = new Map<string, HTMLButtonElement>();
  const selectMaterial = (id: string): void => {
    for (const [materialId, el] of chips) el.classList.toggle('selected', materialId === id);
  };
  for (const material of DICE_MATERIALS) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'dice-material';
    chip.textContent = material.name;
    chip.addEventListener('click', () => {
      setActiveDiceMaterial(material.id);
      selectMaterial(material.id);
      try {
        window.localStorage.setItem(MATERIAL_KEY, material.id);
      } catch {
        // persistence is best-effort
      }
      onChange(currentSetId);
    });
    chips.set(material.id, chip);
    row.appendChild(chip);
  }
  selectMaterial(loadDiceMaterialId());
  container.appendChild(row);
}
