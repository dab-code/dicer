// Result emphasis: a short glow + scale pulse on each read die when a roll
// finalizes. A d20 showing 20 glows gold, a d20 showing 1 glows red.
// Works on die meshes from outside: swaps in a cloned material for the effect,
// then puts the original back and disposes the clone.
import * as THREE from 'three';
import type { DieInstance } from '../dice/diceFactory';

export type EmphasisKind = 'normal' | 'critical' | 'fumble';

const STYLE: Record<EmphasisKind, { color: number; glow: number; scale: number; ms: number }> = {
  normal: { color: 0xffffff, glow: 0.35, scale: 1.1, ms: 650 },
  critical: { color: 0xffb800, glow: 0.9, scale: 1.22, ms: 1600 },
  fumble: { color: 0xff2020, glow: 0.8, scale: 1.15, ms: 1400 },
};

interface Active {
  mesh: THREE.Mesh;
  original: THREE.Material | THREE.Material[];
  clone: THREE.MeshStandardMaterial | null;
  kind: EmphasisKind;
  start: number;
}

export interface Emphasis {
  /**
   * Start the effect on every read die. Returns the kinds, for haptics.
   * `dropped` dice (keep highest/lowest) get the normal effect, never critical/fumble.
   */
  start(
    dice: readonly DieInstance[],
    nowMs: number,
    dropped?: ReadonlySet<DieInstance>,
  ): EmphasisKind[];
  /** Advance the effect. Returns true while something still animates. */
  update(nowMs: number): boolean;
  /** Stop all effects and restore materials. Call before clear/reroll. */
  clear(): void;
}

export function emphasisKind(die: DieInstance, dropped = false): EmphasisKind {
  if (!dropped && die.spec.type === 'd20' && die.read) {
    if (die.read.value === 20) return 'critical';
    if (die.read.value === 1) return 'fumble';
  }
  return 'normal';
}

export function createEmphasis(): Emphasis {
  let active: Active[] = [];

  function restore(a: Active): void {
    a.mesh.scale.setScalar(1);
    // the dice set may have changed during the effect — keep the new material
    if (a.clone && a.mesh.material === a.clone) a.mesh.material = a.original;
    a.clone?.dispose();
  }

  function clear(): void {
    for (const a of active) restore(a);
    active = [];
  }

  return {
    start(dice, nowMs, dropped) {
      clear();
      const kinds: EmphasisKind[] = [];
      for (const die of dice) {
        if (!die.read) continue;
        const kind = emphasisKind(die, dropped?.has(die) ?? false);
        kinds.push(kind);
        const original = die.mesh.material;
        let clone: THREE.MeshStandardMaterial | null = null;
        if (original instanceof THREE.MeshStandardMaterial) {
          clone = original.clone(); // shares textures; dispose() frees only the clone
          clone.emissive.setHex(STYLE[kind].color);
          clone.emissiveIntensity = 0;
          die.mesh.material = clone;
        }
        active.push({ mesh: die.mesh, original, clone, kind, start: nowMs });
      }
      return kinds;
    },

    update(nowMs) {
      if (active.length === 0) return false;
      const still: Active[] = [];
      for (const a of active) {
        const style = STYLE[a.kind];
        const t = (nowMs - a.start) / style.ms;
        if (t >= 1) {
          restore(a);
          continue;
        }
        // fast rise, slow fall
        const env = t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85;
        const ease = env * env * (3 - 2 * env);
        a.mesh.scale.setScalar(1 + (style.scale - 1) * ease);
        if (a.clone) a.clone.emissiveIntensity = style.glow * ease;
        still.push(a);
      }
      active = still;
      return true;
    },

    clear,
  };
}
