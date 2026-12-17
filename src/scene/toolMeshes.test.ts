import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CARD_H, CARD_W, cardSlabGeometry } from './toolMeshes';

describe('cardSlabGeometry', () => {
  const geometry = cardSlabGeometry(0.02);
  const pos = geometry.getAttribute('position');
  const nor = geometry.getAttribute('normal');
  const uv = geometry.getAttribute('uv');
  const index = geometry.getIndex()!;
  const p = (i: number): THREE.Vector3 => new THREE.Vector3().fromBufferAttribute(pos, i);

  it('winds every triangle toward its vertex normals (outward)', () => {
    for (let t = 0; t < index.count; t += 3) {
      const [a, b, c] = [index.getX(t), index.getX(t + 1), index.getX(t + 2)];
      const face = p(b).sub(p(a)).cross(p(c).sub(p(a)));
      if (face.lengthSq() < 1e-12) continue;
      const n = new THREE.Vector3().fromBufferAttribute(nor, a);
      expect(face.dot(n)).toBeGreaterThan(0);
    }
  });

  it('has groups sides, top (+Y), bottom (−Y)', () => {
    expect(geometry.groups.map((g) => g.materialIndex)).toEqual([0, 1, 2]);
    const normalY = (group: number): number =>
      nor.getY(index.getX(geometry.groups[group]!.start));
    expect(normalY(1)).toBe(1);
    expect(normalY(2)).toBe(-1);
  });

  it('maps the face texture unmirrored and upright after a π turn about X', () => {
    const bottom = geometry.groups[2]!;
    for (let t = bottom.start; t < bottom.start + bottom.count; t++) {
      const i = index.getX(t);
      // bottom face: u grows with +X, canvas top (v = 1) at +Z
      expect(uv.getX(i)).toBeCloseTo(pos.getX(i) / CARD_W + 0.5, 6);
      expect(uv.getY(i)).toBeCloseTo(pos.getZ(i) / CARD_H + 0.5, 6);
    }
    const top = geometry.groups[1]!;
    for (let t = top.start; t < top.start + top.count; t++) {
      const i = index.getX(t);
      expect(uv.getY(i)).toBeCloseTo(0.5 - pos.getZ(i) / CARD_H, 6);
    }
  });

  it('keeps the card inside its size with rounded corners', () => {
    geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    expect(box.max.x).toBeCloseTo(CARD_W / 2, 6);
    expect(box.max.z).toBeCloseTo(CARD_H / 2, 6);
    // no vertex sits on the sharp corner
    for (let i = 0; i < pos.count; i++) {
      const corner = Math.abs(pos.getX(i)) > CARD_W / 2 - 1e-3 && Math.abs(pos.getZ(i)) > CARD_H / 2 - 1e-3;
      expect(corner).toBe(false);
    }
  });
});
