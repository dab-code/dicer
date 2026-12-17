// Flick detection (pure): pointer samples of one drag in, a throw direction
// (screen space) and strength 0..1 out. A press without a real drag, or a
// drag that stopped before release, is no flick.

export interface PointerSample {
  x: number;
  y: number;
  t: number;
}

export interface Flick {
  /** Unit vector in screen pixels (y points down). */
  dirX: number;
  dirY: number;
  /** 0..1 from the release speed. */
  strength: number;
}

/** Minimum distance from press to release. */
export const FLICK_MIN_DRAG_PX = 30;
/** The release velocity uses the samples of the last part of the drag. */
export const FLICK_VELOCITY_WINDOW_MS = 80;
/** Release speed (px/ms) below this is no flick. */
export const FLICK_MIN_SPEED = 0.25;
/** Release speed (px/ms) that gives full strength. */
export const FLICK_FULL_SPEED = 2.5;

export function computeFlick(samples: readonly PointerSample[]): Flick | null {
  const first = samples[0];
  const last = samples[samples.length - 1];
  if (!first || !last || samples.length < 2) return null;
  if (Math.hypot(last.x - first.x, last.y - first.y) < FLICK_MIN_DRAG_PX) return null;

  // oldest sample inside the window; if only `last` is inside, the one before it
  let refIndex = samples.findIndex((s) => last.t - s.t <= FLICK_VELOCITY_WINDOW_MS);
  if (refIndex === samples.length - 1) refIndex -= 1;
  const ref = samples[refIndex]!;
  const dt = last.t - ref.t;
  if (dt <= 0) return null;

  const vx = (last.x - ref.x) / dt;
  const vy = (last.y - ref.y) / dt;
  const speed = Math.hypot(vx, vy);
  if (speed < FLICK_MIN_SPEED) return null;
  return {
    dirX: vx / speed,
    dirY: vy / speed,
    strength: Math.min(1, (speed - FLICK_MIN_SPEED) / (FLICK_FULL_SPEED - FLICK_MIN_SPEED)),
  };
}
