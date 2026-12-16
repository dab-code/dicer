import RAPIER from '@dimforge/rapier3d-compat';
import { randRange, randomUnitQuaternion, type Rng } from '../core/random';
import { DIE_RADIUS, captureBodyTransform, type DieInstance } from '../dice/diceFactory';
import { resetSettleTracker } from './settle';
import { TABLE } from './world';

const SPACING = DIE_RADIUS * 2.5;
const SPAWN_HEIGHT = 5;
// highest spawn centre: clear of the ceiling at the wall height
const CEILING_Y = TABLE.wallHeight - DIE_RADIUS - 0.4;
// launch speed range for a throw with a strength (flick, shake); the default
// throw uses 10..16. Walls, ceiling and CCD keep even the top speed inside.
const MIN_STRENGTH_SPEED = 9;
const MAX_STRENGTH_SPEED = 19;
const SPEED_JITTER = 1;
const DIRECTION_JITTER_RAD = 0.25;

export interface ThrowOptions {
  /** Horizontal world direction (x, z) of the throw; need not be unit length. */
  direction?: { x: number; z: number };
  /** 0..1; scales the launch speed. */
  strength?: number;
}

/**
 * Place all dice in a spawn grid above the table along a randomly chosen edge
 * and hurl them at the middle — varying the approach each roll so identical
 * trajectories can't bias low-tumble dice like the d4. The grid is bounded so
 * it always stays inside the walls; overflow stacks into additional layers.
 *
 * With `opts.direction` the dice start at the edge behind that direction and
 * fly along it (with angle jitter); with `opts.strength` the speed comes from
 * the strength. Spin and jitter stay random: physics decides the result.
 */
export function throwDice(
  dice: DieInstance[],
  rng: Rng = Math.random,
  opts: ThrowOptions = {},
): void {
  const dir = unitDirection(opts.direction);
  // table edge to throw from
  const side = dir ? edgeBehind(dir) : Math.floor(rng() * 4);
  const alongWall = side < 2 ? TABLE.width : TABLE.depth;
  const perRow = Math.max(1, Math.floor((alongWall - 4) / SPACING));
  const rows = Math.max(1, Math.floor(((side < 2 ? TABLE.depth : TABLE.width) - 4) / SPACING));
  const perLayer = perRow * rows;
  dice.forEach((die, i) => {
    const layer = Math.floor(i / perLayer);
    const idx = i % perLayer;
    const row = Math.floor(idx / perRow);
    const col = idx % perRow;
    const rowCount = Math.min(perRow, dice.length - layer * perLayer - row * perRow);
    // throw-local frame: u along the spawn edge, v stepping toward the center
    const u = (col - (rowCount - 1) / 2) * SPACING + randRange(-0.6, 0.6, rng);
    const v = row * SPACING + randRange(-0.3, 0.3, rng);
    const pos =
      side === 0
        ? { x: u, z: -TABLE.depth / 2 + 2 + v }
        : side === 1
          ? { x: -u, z: TABLE.depth / 2 - 2 - v }
          : side === 2
            ? { x: -TABLE.width / 2 + 2 + v, z: -u }
            : { x: TABLE.width / 2 - 2 - v, z: u };
    // height jitter, capped so stacked layers stay clear of the ceiling
    const y = Math.min(
      SPAWN_HEIGHT + randRange(0, 1.5, rng) + layer * 2.6,
      CEILING_Y,
    );
    launchDie(die, { ...pos, y }, rng, dir, opts.strength);
  });
}

/** Freeze (held) or release a die body; a held die ignores hits and gravity. */
export function holdDie(die: DieInstance, held: boolean): void {
  die.body.setBodyType(held ? RAPIER.RigidBodyType.Fixed : RAPIER.RigidBodyType.Dynamic, true);
}

function unitDirection(d: { x: number; z: number } | undefined): { x: number; z: number } | null {
  const len = d ? Math.hypot(d.x, d.z) : 0;
  return d && len > 1e-6 ? { x: d.x / len, z: d.z / len } : null;
}

/** Spawn side (see throwDice) whose dice move along `dir` toward the center. */
function edgeBehind(dir: { x: number; z: number }): number {
  // side 0 moves +z, 1 moves -z, 2 moves +x, 3 moves -x
  if (Math.abs(dir.x) >= Math.abs(dir.z)) return dir.x > 0 ? 2 : 3;
  return dir.z > 0 ? 0 : 1;
}

/**
 * Respawn a single die (stuck/cocked, rule rethrow, extra die) from above the table center.
 * `slot`: index of this spawn in the current physics step. Slot 0 spawns anywhere in the
 * center area; slots 1-10 take fixed cells of a grid one layer higher, so no two spawns of
 * one step overlap. Later slots go to a top layer below the ceiling.
 */
export function rethrowSingle(die: DieInstance, rng: Rng = Math.random, slot = 0): void {
  launchDie(die, rethrowPosition(slot, rng), rng);
}

/** Spawn position for `rethrowSingle` (see there). */
export function rethrowPosition(slot: number, rng: Rng): { x: number; y: number; z: number } {
  if (slot <= 0) return { x: randRange(-4, 4, rng), y: SPAWN_HEIGHT + 1, z: randRange(-3, 0, rng) };
  const cell = (slot - 1) % 10;
  const jitter = (SPACING - DIE_RADIUS * 2) / 2 - 0.05; // cells stay apart
  return {
    x: ((cell % 5) - 2) * SPACING + randRange(-jitter, jitter, rng),
    y: Math.min(SPAWN_HEIGHT + 1 + 2.6 * (1 + Math.floor((slot - 1) / 10)), CEILING_Y),
    z: -3 + Math.floor(cell / 5) * SPACING + randRange(-jitter, jitter, rng),
  };
}

function launchDie(
  die: DieInstance,
  pos: { x: number; y: number; z: number },
  rng: Rng,
  dir: { x: number; z: number } | null = null,
  strength?: number,
): void {
  let hx: number;
  let hz: number;
  if (dir) {
    const angle =
      Math.atan2(dir.z, dir.x) + randRange(-DIRECTION_JITTER_RAD, DIRECTION_JITTER_RAD, rng);
    hx = Math.cos(angle);
    hz = Math.sin(angle);
  } else {
    const targetX = randRange(-TABLE.width * 0.25, TABLE.width * 0.25, rng);
    const targetZ = randRange(-TABLE.depth * 0.25, TABLE.depth * 0.25, rng);
    const dx = targetX - pos.x;
    const dz = targetZ - pos.z;
    const horiz = Math.hypot(dx, dz) || 1;
    hx = dx / horiz;
    hz = dz / horiz;
  }
  const speed =
    strength === undefined
      ? randRange(10, 16, rng)
      : MIN_STRENGTH_SPEED +
        (MAX_STRENGTH_SPEED - MIN_STRENGTH_SPEED) * Math.min(1, Math.max(0, strength)) +
        randRange(-SPEED_JITTER, SPEED_JITTER, rng);

  die.body.setTranslation(pos, true);
  die.body.setRotation(randomUnitQuaternion(rng), true);
  die.body.setLinvel({ x: hx * speed, y: randRange(-5, -2, rng), z: hz * speed }, true);
  die.body.setAngvel(
    { x: randRange(-25, 25, rng), y: randRange(-25, 25, rng), z: randRange(-25, 25, rng) },
    true,
  );
  resetSettleTracker(die.tracker);
  die.read = null;
  captureBodyTransform(die, true);
}
