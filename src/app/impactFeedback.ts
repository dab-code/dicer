// Turns die impacts into sound and haptics. Call beforeStep() just before and
// afterStep() just after each physics step: velocity set by a throw or nudge
// happens outside the step, so it never counts as an impact.
import type { DieInstance } from '../dice/diceFactory';
import { impactStrength, type Vec3 } from '../physics/impact';
import { GRAVITY_Y, PHYSICS_STEP_MS } from '../physics/world';

const PER_DIE_GAP_MS = 45;
const HAPTIC_MIN_STRENGTH = 0.45;

interface DieAudioState {
  vel: Vec3;
  lastHit: number;
}

export interface ImpactFeedback {
  beforeStep(dice: readonly DieInstance[]): void;
  afterStep(dice: readonly DieInstance[], nowMs: number): void;
}

export function createImpactFeedback(
  onSound: (strength: number) => void,
  onHaptic: () => void,
): ImpactFeedback {
  const state = new WeakMap<DieInstance, DieAudioState>();
  const dtSec = PHYSICS_STEP_MS / 1000;

  return {
    beforeStep(dice) {
      for (const die of dice) {
        const v = die.body.linvel();
        const s = state.get(die);
        if (s) {
          s.vel.x = v.x;
          s.vel.y = v.y;
          s.vel.z = v.z;
        } else {
          state.set(die, { vel: { x: v.x, y: v.y, z: v.z }, lastHit: -Infinity });
        }
      }
    },

    afterStep(dice, nowMs) {
      for (const die of dice) {
        const s = state.get(die);
        if (!s || die.body.isSleeping()) continue;
        const strength = impactStrength(s.vel, die.body.linvel(), GRAVITY_Y, dtSec);
        if (strength === 0 || nowMs - s.lastHit < PER_DIE_GAP_MS) continue;
        s.lastHit = nowMs;
        onSound(strength);
        if (strength >= HAPTIC_MIN_STRENGTH) onHaptic();
      }
    },
  };
}
