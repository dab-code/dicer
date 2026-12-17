// Shake detection (pure): linear-acceleration samples in, "shake with
// strength 0..1" out. A shake is several separate jolts above the threshold
// inside a short window; a single bump (phone put down) is not a shake.

/** Linear acceleration (m/s², gravity removed) that counts as a jolt. */
export const SHAKE_THRESHOLD = 15;
/** Peak linear acceleration that gives full strength. */
export const SHAKE_FULL = 40;
export const SHAKE_WINDOW_MS = 800;
/** Jolts closer together than this are one jolt. */
export const SHAKE_JOLT_GAP_MS = 80;
export const SHAKE_MIN_JOLTS = 3;
/** After a shake, ignore samples for this long (debounce). */
export const SHAKE_COOLDOWN_MS = 1500;

const GRAVITY = 9.81;

export interface Axes {
  x: number | null;
  y: number | null;
  z: number | null;
}

export interface ShakeDetector {
  /** Add one sample. Returns the shake strength 0..1, or null for no shake. */
  push(magnitude: number, tMs: number): number | null;
}

/**
 * Linear acceleration magnitude from a devicemotion event's two readings.
 * Uses `acceleration` when the platform gives it, else removes gravity from
 * `accelerationIncludingGravity` by magnitude.
 */
export function linearMagnitude(acc: Axes | null, accWithGravity: Axes | null): number {
  if (acc && acc.x !== null && acc.y !== null && acc.z !== null) {
    return Math.hypot(acc.x, acc.y, acc.z);
  }
  if (
    accWithGravity &&
    accWithGravity.x !== null &&
    accWithGravity.y !== null &&
    accWithGravity.z !== null
  ) {
    return Math.abs(Math.hypot(accWithGravity.x, accWithGravity.y, accWithGravity.z) - GRAVITY);
  }
  return 0;
}

export function createShakeDetector(): ShakeDetector {
  let jolts: { t: number; m: number }[] = [];
  let lastShake = -Infinity;

  return {
    push(magnitude, tMs) {
      if (tMs - lastShake < SHAKE_COOLDOWN_MS) return null;
      jolts = jolts.filter((j) => tMs - j.t <= SHAKE_WINDOW_MS);
      if (magnitude < SHAKE_THRESHOLD) return null;
      const prev = jolts[jolts.length - 1];
      if (prev && tMs - prev.t < SHAKE_JOLT_GAP_MS) {
        prev.m = Math.max(prev.m, magnitude); // same jolt
      } else {
        jolts.push({ t: tMs, m: magnitude });
      }
      if (jolts.length < SHAKE_MIN_JOLTS) return null;
      const peak = Math.max(...jolts.map((j) => j.m));
      jolts = [];
      lastShake = tMs;
      return Math.min(1, Math.max(0, (peak - SHAKE_THRESHOLD) / (SHAKE_FULL - SHAKE_THRESHOLD)));
    },
  };
}
