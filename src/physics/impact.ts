/**
 * Pure impact detection. Compares a die's linear velocity before and after one
 * physics step; the change that gravity does not explain is a contact impulse.
 * No three/rapier imports — plain numbers in, impact strength out.
 */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** |Δv| (units/s) below this is rolling/sliding friction, not an impact. */
export const IMPACT_MIN_DV = 2.5;
/** |Δv| at or above this is a full-strength impact (strength 1). */
export const IMPACT_FULL_DV = 14;

/**
 * Impact strength 0..1 for one step. 0 = no impact.
 * `gravityY` is the world gravity (negative = down), `dtSec` the step length.
 */
export function impactStrength(before: Vec3, after: Vec3, gravityY: number, dtSec: number): number {
  const dv = Math.hypot(
    after.x - before.x,
    after.y - before.y - gravityY * dtSec,
    after.z - before.z,
  );
  if (dv < IMPACT_MIN_DV) return 0;
  return Math.min(1, (dv - IMPACT_MIN_DV) / (IMPACT_FULL_DV - IMPACT_MIN_DV));
}
