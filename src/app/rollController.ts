import type * as THREE from 'three';
import type { HistoryStore } from '../core/history';
import { d10Value, formatNotation, percentileValue } from '../core/notation';
import { randRange, type Rng } from '../core/random';
import { decideSettled, dieMax, planExtraRemoval, scoreRoll } from '../core/rules';
import {
  REQUEST_DIE_TYPES,
  type DieResult,
  type PhysicalDieType,
  type RollRequest,
  type RollResult,
} from '../core/types';
import {
  captureBodyTransform,
  createDie,
  disposeDie,
  syncMesh,
  type DieInstance,
} from '../dice/diceFactory';
import { readFace } from '../dice/faceReader';
import { DEFAULT_SETTLE_PARAMS, resetSettleTracker, tickSettle } from '../physics/settle';
import { holdDie, rethrowSingle, throwDice, type ThrowOptions } from '../physics/throwDice';
import type { PhysicsWorld } from '../physics/world';

const MAX_NUDGES = 2;
const MAX_REROLLS = 1;

export interface RollControllerDeps {
  scene: THREE.Scene;
  physics: PhysicsWorld;
  history: HistoryStore;
  /** `dropped`: dice that keep highest/lowest dropped (a d100 pair: both dice). */
  onResult: (result: RollResult, dropped: ReadonlySet<DieInstance>) => void;
  onRollingChange: (rolling: boolean) => void;
  rng?: Rng;
}

export interface RollController {
  /**
   * Throw the request. With locked dice and the same request, throws only the
   * unlocked dice (nothing if all are locked); else replaces all dice.
   */
  roll(request: RollRequest, opts?: ThrowOptions): void;
  /** Re-throw the last request. Returns false if there is none. */
  reroll(): boolean;
  /** Rethrow one settled die, keeping the rest. Returns false if unavailable. */
  rerollDie(die: DieInstance): boolean;
  clear(): void;
  /** Lock or unlock a settled die (a d100 pair locks together). Returns false if unavailable. */
  toggleLock(die: DieInstance): boolean;
  isLocked(die: DieInstance): boolean;
  /** Advance settle/read logic; call once per physics step. */
  tick(dtMs: number): void;
  /** Apply interpolated transforms to meshes; call once per rendered frame. */
  syncMeshes(alpha: number): void;
  isRolling(): boolean;
  allSleeping(): boolean;
  dice(): readonly DieInstance[];
  lastRequest(): RollRequest | null;
}

export function createRollController(deps: RollControllerDeps): RollController {
  const { scene, physics, history, rng = Math.random } = deps;

  let dice: DieInstance[] = [];
  let rolling = false;
  let request: RollRequest | null = null;
  const locked = new Set<DieInstance>();

  function setRolling(value: boolean): void {
    if (rolling !== value) {
      rolling = value;
      deps.onRollingChange(value);
    }
  }

  // Rule state per die (reroll 1s, explode). A rethrow of a kept die deletes its entry.
  const ruleFlags = new WeakMap<DieInstance, { rerolled?: boolean; exploded?: boolean }>();
  const extraDice = new WeakSet<DieInstance>();
  /** Extra die → the die whose explosion added it. A detached (locked) extra has no entry. */
  const parentOf = new Map<DieInstance, DieInstance>();
  /** Spawns in the current physics step; each gets its own spawn position. */
  let spawnSlot = 0;
  /** Time all dice had a read, waiting for all unlocked dice to rest at the same time. */
  let confirmWaitMs = 0;

  function removeAllDice(): void {
    for (const die of dice) disposeDie(die, scene, physics);
    dice = [];
    locked.clear();
    parentOf.clear();
  }

  function clearExploded(die: DieInstance): void {
    const flags = ruleFlags.get(die);
    if (flags?.exploded) ruleFlags.set(die, flags.rerolled ? { rerolled: true } : {});
  }

  /** Remove the unlocked extras of `rethrown` (recursively) and the `drop` extras. */
  function removeExtras(rethrown: readonly DieInstance[], drop: readonly DieInstance[]): void {
    const plan = planExtraRemoval(parentOf, rethrown, drop, (d) => locked.has(d));
    if (plan.remove.length === 0 && plan.detach.length === 0) return;
    const gone = new Set(plan.remove);
    for (const die of plan.remove) {
      disposeDie(die, scene, physics);
      parentOf.delete(die);
    }
    dice = dice.filter((die) => !gone.has(die));
    for (const die of plan.detach) parentOf.delete(die); // stays an extra: counts toward the cap
    for (const die of plan.unexplode) clearExploded(die);
  }

  function expand(req: RollRequest): DieInstance[] {
    const spawned: DieInstance[] = [];
    let nextPair = 1;
    for (const type of REQUEST_DIE_TYPES) {
      const count = req.counts[type] ?? 0;
      for (let i = 0; i < count; i++) {
        if (type === 'd100') {
          const pairId = nextPair++;
          spawned.push(createDie('d10tens', 'd100', pairId, scene, physics));
          spawned.push(createDie('d10', 'd100', pairId, scene, physics));
        } else {
          spawned.push(createDie(type as PhysicalDieType, type, null, scene, physics));
        }
      }
    }
    return spawned;
  }

  function nudge(die: DieInstance): void {
    const mass = die.body.mass();
    const pos = die.body.translation();
    const toCenter = Math.hypot(pos.x, pos.z) || 1;
    die.body.applyImpulse(
      {
        x: (-pos.x / toCenter) * 3 * mass + randRange(-1, 1, rng) * mass,
        y: 5 * mass,
        z: (-pos.z / toCenter) * 3 * mass + randRange(-1, 1, rng) * mass,
      },
      true,
    );
    die.body.applyTorqueImpulse(
      {
        x: randRange(-2.5, 2.5, rng) * mass,
        y: randRange(-2.5, 2.5, rng) * mass,
        z: randRange(-2.5, 2.5, rng) * mass,
      },
      true,
    );
    die.nudges += 1;
    resetSettleTracker(die.tracker);
  }

  function handleSettled(die: DieInstance): void {
    const read = readFace(die.spec, die.body.rotation());
    if (read.kind === 'ok') {
      die.read = read;
      applyRules(die);
    } else if (die.nudges < MAX_NUDGES) {
      nudge(die);
    } else if (die.rerolls < MAX_REROLLS) {
      die.rerolls += 1;
      die.nudges = 0;
      rethrowSingle(die, rng);
    } else {
      die.read = read; // never deadlock — accept the best face
      applyRules(die);
    }
  }

  /** Rule steps 1-2 (rules.ts): rethrow a 1 once, or add an extra die on a max. Not for d100. */
  function applyRules(die: DieInstance): void {
    if (!request || !die.read || die.pairId !== null) return;
    const type = die.requestType;
    const value = type === 'd10' ? d10Value(die.read.value) : die.read.value;
    const flags = ruleFlags.get(die) ?? {};
    const extras = dice.filter((d) => d.requestType === type && extraDice.has(d)).length;
    const decision = decideSettled(type, request.rules?.[type], value, !!flags.rerolled, extras);
    if (decision === 'rethrow') {
      ruleFlags.set(die, { ...flags, rerolled: true });
      die.nudges = 0;
      die.rerolls = 0;
      rethrowSingle(die, rng, spawnSlot++); // read = null: the roll waits for the new value
    } else if (decision === 'extra' && !flags.exploded) {
      ruleFlags.set(die, { ...flags, exploded: true });
      const extra = createDie(die.spec.type, type, null, scene, physics);
      extraDice.add(extra);
      parentOf.set(extra, die);
      dice.push(extra); // tick() also reaches it in this loop, so the roll waits for it
      rethrowSingle(extra, rng, spawnSlot++);
    }
  }

  function atRest(die: DieInstance): boolean {
    return (
      die.body.isSleeping() ||
      (vecMag(die.body.linvel()) < DEFAULT_SETTLE_PARAMS.linVelEps &&
        vecMag(die.body.angvel()) < DEFAULT_SETTLE_PARAMS.angVelEps)
    );
  }

  /**
   * All dice have a read. Read every unlocked die again from its current orientation (a hit
   * may have turned it over). Returns true when the reads are final.
   * `force` (waited too long for rest): take the visible faces as they are, no rules.
   */
  function confirmReads(force: boolean): boolean {
    const free = dice.filter((die) => !locked.has(die));
    if (!force && !free.every(atRest)) return false;
    let final = true;
    for (const die of free) {
      const old = die.read;
      if (!old || !dice.includes(die)) continue; // removed by a rule step in this loop
      const read = readFace(die.spec, die.body.rotation());
      if (read.kind === old.kind && read.faceIndex === old.faceIndex) continue;
      if (force) {
        die.read = read;
        continue;
      }
      final = false;
      // a new value: an explosion stands only while the die still shows its maximum
      const value = die.requestType === 'd10' ? d10Value(read.value) : read.value;
      if (read.kind !== 'ok' || value !== dieMax(die.requestType)) {
        removeExtras([die], []);
        clearExploded(die);
      }
      die.read = null;
      handleSettled(die); // normal handling: nudge if cocked, else rules (each at most once)
    }
    return final;
  }

  function ruleMarks(die: DieInstance): Pick<DieResult, 'rerolled' | 'exploded'> {
    const flags = ruleFlags.get(die);
    return {
      ...(flags?.rerolled ? { rerolled: true } : {}),
      ...(flags?.exploded ? { exploded: true } : {}),
    };
  }

  function finalize(): void {
    if (!request) return;
    // each result with the dice that show it (a d100 pair: both dice)
    const entries: { result: DieResult; dice: DieInstance[] }[] = [];
    const pairedUnits = new Map<number, DieInstance>();
    for (const die of dice) {
      if (die.pairId !== null && die.spec.type === 'd10') pairedUnits.set(die.pairId, die);
    }
    for (const die of dice) {
      const value = die.read!.value;
      if (die.pairId !== null) {
        if (die.spec.type !== 'd10tens') continue; // pair is reported once, by its tens die
        const unitsDie = pairedUnits.get(die.pairId)!;
        const units = unitsDie.read!.value;
        entries.push({
          result: {
            type: 'd100',
            value: percentileValue(value, units),
            parts: { tens: value, units },
          },
          dice: [die, unitsDie],
        });
      } else if (die.requestType === 'd10') {
        entries.push({
          result: { type: 'd10', value: d10Value(value), ...ruleMarks(die) },
          dice: [die],
        });
      } else {
        entries.push({ result: { type: die.requestType, value, ...ruleMarks(die) }, dice: [die] });
      }
    }
    // extra (exploded) dice are appended to `dice`; keep each term together (stable sort)
    entries.sort(
      (a, b) =>
        REQUEST_DIE_TYPES.indexOf(a.result.type) - REQUEST_DIE_TYPES.indexOf(b.result.type),
    );
    const score = scoreRoll(request, entries.map((e) => e.result));
    // scoreRoll keeps the order: score.dice[i] belongs to entries[i]
    const dropped = new Set<DieInstance>();
    score.dice.forEach((scored, i) => {
      if (scored.dropped) for (const die of entries[i]?.dice ?? []) dropped.add(die);
    });
    const result: RollResult = {
      request,
      notation: formatNotation(request),
      dice: score.dice,
      total: score.total,
      ...(score.successes !== undefined ? { successes: score.successes } : {}),
      timestamp: Date.now(),
    };
    history.add(result);
    setRolling(false);
    deps.onResult(result, dropped);
  }

  return {
    roll(req, opts) {
      if (locked.size > 0 && request && formatNotation(req) === formatNotation(request)) {
        const free = dice.filter((die) => !locked.has(die));
        if (rolling || free.length === 0) return;
        // unlocked extra (exploded) dice leave: each term restarts from its count plus locked extras
        // (and their extras); a locked parent that loses its extra loses its "exploded" mark
        const throwable = free.filter((die) => !extraDice.has(die));
        removeExtras(throwable, free.filter((die) => extraDice.has(die)));
        for (const die of throwable) {
          die.nudges = 0;
          die.rerolls = 0;
          ruleFlags.delete(die); // a fresh throw: reroll 1s and explode apply again
        }
        // nothing to throw (only extras were free): the next tick re-scores the locked dice
        if (throwable.length > 0) throwDice(throwable, rng, opts);
        confirmWaitMs = 0;
        setRolling(true);
        return;
      }
      removeAllDice();
      request = { counts: { ...req.counts }, modifiers: { ...req.modifiers }, ...(req.rules ? { rules: structuredClone(req.rules) } : {}) };
      dice = expand(request);
      if (dice.length === 0) return;
      throwDice(dice, rng, opts);
      confirmWaitMs = 0;
      setRolling(true);
    },

    reroll() {
      if (!request || rolling) return false;
      this.roll(request);
      return true;
    },

    rerollDie(die) {
      if (rolling || !die.read || !dice.includes(die) || locked.has(die)) return false;
      die.nudges = 0;
      die.rerolls = 0; // fresh cocked-recovery budget
      removeExtras([die], []); // its explosion is gone with its value
      ruleFlags.delete(die); // a fresh throw: reroll 1s and explode apply again; finalize re-scores
      rethrowSingle(die, rng); // resets tracker, read = null, captures transform
      confirmWaitMs = 0;
      setRolling(true);
      return true;
    },

    clear() {
      removeAllDice();
      setRolling(false);
    },

    toggleLock(die) {
      if (rolling || !die.read || !dice.includes(die)) return false;
      const lock = !locked.has(die);
      const group = die.pairId === null ? [die] : dice.filter((d) => d.pairId === die.pairId);
      for (const d of group) {
        if (lock) locked.add(d);
        else locked.delete(d);
        holdDie(d, lock);
      }
      return true;
    },

    isLocked: (die) => locked.has(die),

    tick(dtMs) {
      for (const die of dice) captureBodyTransform(die);
      if (!rolling) return;
      spawnSlot = 0;
      let allRead = true;
      for (const die of dice) {
        if (die.read) continue;
        const phase = tickSettle(die.tracker, {
          linVelMag: vecMag(die.body.linvel()),
          angVelMag: vecMag(die.body.angvel()),
          dtMs,
          sleeping: die.body.isSleeping(),
        });
        if (phase === 'settled') handleSettled(die);
        if (!die.read) allRead = false;
      }
      if (!allRead || dice.length === 0) {
        confirmWaitMs = 0;
        return;
      }
      confirmWaitMs += dtMs;
      if (confirmReads(confirmWaitMs >= DEFAULT_SETTLE_PARAMS.timeoutMs)) finalize();
    },

    syncMeshes(alpha) {
      for (const die of dice) syncMesh(die, alpha);
    },

    isRolling: () => rolling,
    allSleeping: () => dice.every((die) => locked.has(die) || die.body.isSleeping()),
    dice: () => dice,
    lastRequest: () => request,
  };
}

function vecMag(v: { x: number; y: number; z: number }): number {
  return Math.hypot(v.x, v.y, v.z);
}
