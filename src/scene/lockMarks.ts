// Lock marks: a flat amber ring on the table under each locked die. The ring
// sits around the die, so it never hides the face number.
import * as THREE from 'three';
import type { DieInstance } from '../dice/diceFactory';

export interface LockMarks {
  /** Show a ring under exactly these dice. Returns true if anything changed. */
  sync(locked: readonly DieInstance[]): boolean;
}

export function createLockMarks(scene: THREE.Scene): LockMarks {
  // shared for the app lifetime, like the die geometry cache
  const geometry = new THREE.RingGeometry(1.35, 1.65, 48);
  geometry.rotateX(-Math.PI / 2);
  const material = new THREE.MeshBasicMaterial({
    color: 0xe8a317,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const rings = new Map<DieInstance, THREE.Mesh>();

  return {
    sync(locked) {
      let changed = false;
      for (const [die, ring] of rings) {
        if (locked.includes(die)) continue;
        scene.remove(ring);
        rings.delete(die);
        changed = true;
      }
      for (const die of locked) {
        if (rings.has(die)) continue;
        const ring = new THREE.Mesh(geometry, material);
        ring.position.set(die.currPos.x, 0.03, die.currPos.z);
        scene.add(ring);
        rings.set(die, ring);
        changed = true;
      }
      return changed;
    },
  };
}
