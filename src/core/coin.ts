import type { Quat } from './types';

export type CoinFace = 'heads' | 'tails' | 'edge';

/** A face counts when the coin axis is within this angle of vertical. */
export const COIN_FLAT_DEG = 30;

/**
 * Read a settled coin. Heads is the body's local +Y face. The world-Y part of
 * the rotated local Y axis is 1 - 2(x² + z²) for a unit quaternion.
 */
export function readCoin(q: Quat): CoinFace {
  const upY = 1 - 2 * (q.x * q.x + q.z * q.z);
  const limit = Math.cos((COIN_FLAT_DEG * Math.PI) / 180);
  if (upY >= limit) return 'heads';
  if (upY <= -limit) return 'tails';
  return 'edge';
}
