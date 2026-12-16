import type { StorageLike } from './history';
import { dieMax, normalizeRules } from './rules';
import { REQUEST_DIE_TYPES, type RequestDieType, type RollRequest, type TermRules } from './types';

export interface Preset {
  name: string;
  request: RollRequest;
}

export interface PresetStore {
  /** Oldest first. */
  list(): readonly Preset[];
  /** Save under `name` (trimmed). Same name replaces. False if the name is empty/too long or the list is full. */
  add(name: string, request: RollRequest): boolean;
  remove(name: string): void;
}

export const MAX_PRESETS = 12;
export const MAX_PRESET_NAME = 24;

const KEY = 'dicer3d.presets';
const MAX_PHYSICAL_DICE = 20; // same limit as the picker
const MODIFIER_RANGE = 20;

/** Add or replace a preset. Returns the new list, or null if not allowed. Does not mutate. */
export function addPreset(list: readonly Preset[], name: string, request: RollRequest): Preset[] | null {
  const trimmed = name.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_PRESET_NAME) return null;
  const clean = cleanRequest(request);
  if (!clean) return null;
  const index = list.findIndex((p) => p.name === trimmed);
  if (index >= 0) return list.map((p, i) => (i === index ? { name: trimmed, request: clean } : p));
  if (list.length >= MAX_PRESETS) return null;
  return [...list, { name: trimmed, request: clean }];
}

export function removePreset(list: readonly Preset[], name: string): Preset[] {
  return list.filter((p) => p.name !== name);
}

export function serializePresets(list: readonly Preset[]): string {
  return JSON.stringify(list);
}

/** Parse stored data. Invalid entries are skipped; bad JSON gives an empty list. */
export function parsePresets(raw: string | null): Preset[] {
  if (!raw) return [];
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  let out: Preset[] = [];
  for (const item of data) {
    if (!isObject(item) || typeof item.name !== 'string') continue;
    const next = addPreset(out, item.name, item.request as RollRequest);
    if (next) out = next;
  }
  return out;
}

export function createPresetStore(storage?: StorageLike): PresetStore {
  let presets = parsePresets(read(storage));
  return {
    list: () => presets,
    add(name, request) {
      const next = addPreset(presets, name, request);
      if (!next) return false;
      presets = next;
      write(storage, presets);
      return true;
    },
    remove(name) {
      presets = removePreset(presets, name);
      write(storage, presets);
    },
  };
}

/** Valid copy of a request with only known types and sane values, or null. */
function cleanRequest(value: unknown): RollRequest | null {
  if (!isObject(value) || !isObject(value.counts)) return null;
  const modifiersIn = isObject(value.modifiers) ? value.modifiers : {};
  const rulesIn = isObject(value.rules) ? value.rules : {};
  const counts: Partial<Record<RequestDieType, number>> = {};
  const modifiers: Partial<Record<RequestDieType, number>> = {};
  const rules: Partial<Record<RequestDieType, TermRules>> = {};
  let physical = 0;
  for (const type of REQUEST_DIE_TYPES) {
    const count = value.counts[type];
    if (isInt(count) && count > 0) {
      counts[type] = count;
      physical += count * (type === 'd100' ? 2 : 1);
    }
    const mod = modifiersIn[type];
    if (isInt(mod) && mod !== 0 && Math.abs(mod) <= MODIFIER_RANGE) modifiers[type] = mod;
    const r = cleanRules(rulesIn[type], type);
    const normalized = r ? normalizeRules(type, r) : undefined;
    if (normalized) rules[type] = normalized;
  }
  if (physical === 0 || physical > MAX_PHYSICAL_DICE) return null;
  return Object.keys(rules).length > 0 ? { counts, modifiers, rules } : { counts, modifiers };
}

function cleanRules(value: unknown, type: RequestDieType): TermRules | undefined {
  if (!isObject(value)) return undefined;
  const out: TermRules = {};
  if (value.explode === true) out.explode = true;
  if (value.rerollOnes === true) out.rerollOnes = true;
  if (isInt(value.successTarget)) out.successTarget = Math.max(1, Math.min(dieMax(type), value.successTarget));
  const keep = value.keep;
  if (isObject(keep) && (keep.mode === 'highest' || keep.mode === 'lowest') && isInt(keep.count)) {
    out.keep = { mode: keep.mode, count: Math.max(1, Math.min(MAX_PHYSICAL_DICE, keep.count)) };
  }
  return out;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value);
}

function read(storage?: StorageLike): string | null {
  try {
    return storage?.getItem(KEY) ?? null;
  } catch {
    return null;
  }
}

function write(storage: StorageLike | undefined, presets: readonly Preset[]): void {
  try {
    storage?.setItem(KEY, serializePresets(presets));
  } catch {
    // storage full or unavailable — presets just won't persist
  }
}
