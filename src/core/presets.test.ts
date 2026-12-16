import { describe, expect, it } from 'vitest';
import type { StorageLike } from './history';
import {
  MAX_PRESETS,
  addPreset,
  createPresetStore,
  parsePresets,
  removePreset,
  serializePresets,
} from './presets';
import type { RollRequest } from './types';

function fakeStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

const attack: RollRequest = {
  counts: { d20: 2 },
  modifiers: { d20: 5 },
  rules: { d20: { keep: { mode: 'highest', count: 1 } } },
};
const damage: RollRequest = { counts: { d6: 2 }, modifiers: { d6: 3 } };

describe('addPreset', () => {
  it('adds a trimmed name and keeps rules', () => {
    const list = addPreset([], '  Attack ', attack);
    expect(list).toEqual([{ name: 'Attack', request: attack }]);
  });

  it('replaces a preset with the same name', () => {
    const list = addPreset(addPreset([], 'A', attack)!, 'A', damage);
    expect(list).toEqual([{ name: 'A', request: damage }]);
  });

  it('rejects empty and too long names', () => {
    expect(addPreset([], '   ', damage)).toBeNull();
    expect(addPreset([], 'x'.repeat(25), damage)).toBeNull();
    expect(addPreset([], 'x'.repeat(24), damage)).not.toBeNull();
  });

  it('rejects a request with no dice or too many dice', () => {
    expect(addPreset([], 'none', { counts: {}, modifiers: {} })).toBeNull();
    expect(addPreset([], 'big', { counts: { d100: 11 }, modifiers: {} })).toBeNull();
  });

  it('limits the list to MAX_PRESETS but still allows a replace', () => {
    let list = addPreset([], 'p0', damage)!;
    for (let i = 1; i < MAX_PRESETS; i++) list = addPreset(list, `p${i}`, damage)!;
    expect(list).toHaveLength(MAX_PRESETS);
    expect(addPreset(list, 'one more', damage)).toBeNull();
    expect(addPreset(list, 'p3', attack)).toHaveLength(MAX_PRESETS);
  });

  it('drops d100 explode/reroll and zero modifiers', () => {
    const list = addPreset([], 'pct', {
      counts: { d100: 1 },
      modifiers: { d100: 0 },
      rules: { d100: { explode: true, rerollOnes: true } },
    });
    expect(list![0]!.request).toEqual({ counts: { d100: 1 }, modifiers: {} });
  });
});

describe('removePreset', () => {
  it('removes by name', () => {
    const list = addPreset(addPreset([], 'A', attack)!, 'B', damage)!;
    expect(removePreset(list, 'A').map((p) => p.name)).toEqual(['B']);
  });
});

describe('parsePresets', () => {
  it('round-trips serialize', () => {
    const list = addPreset(addPreset([], 'A', attack)!, 'B', damage)!;
    expect(parsePresets(serializePresets(list))).toEqual(list);
  });

  it('gives an empty list for bad data', () => {
    expect(parsePresets(null)).toEqual([]);
    expect(parsePresets('not json')).toEqual([]);
    expect(parsePresets('{"a":1}')).toEqual([]);
  });

  it('skips invalid entries and invalid fields', () => {
    const raw = JSON.stringify([
      { name: 'ok', request: { counts: { d6: 2, d7: 3 }, modifiers: { d6: 'x' } } },
      { name: 42, request: damage },
      { name: 'no request' },
      { name: 'bad count', request: { counts: { d6: 1.5 }, modifiers: {} } },
      {
        name: 'bad rules',
        request: { counts: { d8: 1 }, modifiers: {}, rules: { d8: { keep: { mode: 'x', count: 1 }, explode: 'yes' } } },
      },
    ]);
    expect(parsePresets(raw)).toEqual([
      { name: 'ok', request: { counts: { d6: 2 }, modifiers: {} } },
      { name: 'bad rules', request: { counts: { d8: 1 }, modifiers: {} } },
    ]);
  });

  it('clamps a stored success target and keep count', () => {
    const raw = JSON.stringify([
      {
        name: 'high',
        request: {
          counts: { d6: 5 },
          modifiers: {},
          rules: { d6: { successTarget: 50, keep: { mode: 'highest', count: 99 } } },
        },
      },
    ]);
    expect(parsePresets(raw)[0]!.request.rules).toEqual({
      d6: { successTarget: 6, keep: { mode: 'highest', count: 20 } },
    });
  });
});

describe('createPresetStore', () => {
  it('persists and reloads', () => {
    const storage = fakeStorage();
    const s1 = createPresetStore(storage);
    expect(s1.add('Attack', attack)).toBe(true);
    expect(s1.add('', attack)).toBe(false);
    const s2 = createPresetStore(storage);
    expect(s2.list()).toEqual([{ name: 'Attack', request: attack }]);
    s2.remove('Attack');
    expect(createPresetStore(storage).list()).toEqual([]);
  });

  it('works without storage', () => {
    const s = createPresetStore();
    s.add('A', damage);
    expect(s.list()).toHaveLength(1);
  });
});
