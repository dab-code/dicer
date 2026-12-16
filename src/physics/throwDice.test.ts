import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { DieInstance } from '../dice/diceFactory';
import { createSettleTracker } from './settle';
import { rethrowPosition, throwDice } from './throwDice';
import { DIE_RADIUS } from '../dice/diceFactory';
import { TABLE } from './world';

interface Vec {
  x: number;
  y: number;
  z: number;
}

/** A die with a recording body stub: only what throwDice touches. */
function fakeDie(): DieInstance & { pos: Vec; vel: Vec } {
  const state = { pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 } };
  const die = {
    body: {
      setTranslation: (p: Vec) => (state.pos = { ...p }),
      setRotation: () => undefined,
      setLinvel: (v: Vec) => (state.vel = { ...v }),
      setAngvel: () => undefined,
      translation: () => state.pos,
      rotation: () => ({ x: 0, y: 0, z: 0, w: 1 }),
    },
    tracker: createSettleTracker(),
    read: null,
    prevPos: new THREE.Vector3(),
    prevQuat: new THREE.Quaternion(),
    currPos: new THREE.Vector3(),
    currQuat: new THREE.Quaternion(),
    get pos() {
      return state.pos;
    },
    get vel() {
      return state.vel;
    },
  };
  return die as unknown as DieInstance & { pos: Vec; vel: Vec };
}

/** Deterministic rng for repeatable tests. */
function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

function horizSpeed(v: Vec): number {
  return Math.hypot(v.x, v.z);
}

describe('throwDice with options', () => {
  it('keeps the default throw unchanged without options', () => {
    const a = [fakeDie(), fakeDie()];
    const b = [fakeDie(), fakeDie()];
    throwDice(a, seeded(7));
    throwDice(b, seeded(7), {});
    expect(b.map((d) => d.vel)).toEqual(a.map((d) => d.vel));
    for (const d of a) {
      expect(horizSpeed(d.vel)).toBeGreaterThanOrEqual(10 - 1e-9);
      expect(horizSpeed(d.vel)).toBeLessThanOrEqual(16 + 1e-9);
    }
  });

  it('throws along the given direction, from inside the walls', () => {
    for (const direction of [
      { x: 1, z: 0 },
      { x: -1, z: 0.2 },
      { x: 0.1, z: 1 },
      { x: 0, z: -3 },
    ]) {
      const dice = Array.from({ length: 12 }, fakeDie);
      throwDice(dice, seeded(3), { direction, strength: 0.5 });
      const len = Math.hypot(direction.x, direction.z);
      for (const d of dice) {
        const cos = (d.vel.x * direction.x + d.vel.z * direction.z) / (horizSpeed(d.vel) * len);
        expect(cos).toBeGreaterThan(Math.cos(0.26));
        expect(Math.abs(d.pos.x)).toBeLessThan(TABLE.width / 2);
        expect(Math.abs(d.pos.z)).toBeLessThan(TABLE.depth / 2);
        expect(d.pos.y).toBeLessThan(TABLE.wallHeight);
      }
    }
  });

  it('scales speed with strength inside safe limits', () => {
    const speedAt = (strength: number): number[] => {
      const dice = Array.from({ length: 6 }, fakeDie);
      throwDice(dice, seeded(11), { strength });
      return dice.map((d) => horizSpeed(d.vel));
    };
    const weak = speedAt(0);
    const strong = speedAt(1);
    const over = speedAt(5);
    expect(Math.max(...weak)).toBeLessThan(Math.min(...strong));
    for (const s of [...weak, ...strong, ...over]) {
      expect(s).toBeGreaterThanOrEqual(8);
      expect(s).toBeLessThanOrEqual(20);
    }
  });
});

describe('rethrowPosition', () => {
  it('gives the spawns of one step separate positions inside the walls and below the ceiling', () => {
    for (let run = 0; run < 50; run++) {
      const spots = Array.from({ length: 11 }, (_, slot) => rethrowPosition(slot, Math.random));
      for (const p of spots) {
        expect(Math.abs(p.x)).toBeLessThan(TABLE.width / 2 - DIE_RADIUS);
        expect(Math.abs(p.z)).toBeLessThan(TABLE.depth / 2 - DIE_RADIUS);
        expect(p.y).toBeLessThan(TABLE.wallHeight - DIE_RADIUS);
      }
      for (let i = 0; i < spots.length; i++) {
        for (let j = i + 1; j < spots.length; j++) {
          const a = spots[i]!;
          const b = spots[j]!;
          expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeGreaterThanOrEqual(DIE_RADIUS * 2);
        }
      }
    }
  });
});
