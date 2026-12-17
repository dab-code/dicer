import { describe, expect, it } from 'vitest';
import { boxBlur, normalMapFromHeight, photoHeight, surfaceMaps } from './coinArt';

const decode = (map: Uint8ClampedArray, size: number, x: number, y: number): number[] => {
  const o = (y * size + x) * 4;
  return [0, 1, 2].map((c) => (map[o + c]! / 255) * 2 - 1);
};

describe('normalMapFromHeight', () => {
  it('gives (0, 0, 1) on a flat height map', () => {
    const size = 8;
    const map = normalMapFromHeight(new Float32Array(size * size).fill(0.4), size, 100);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const [nx, ny, nz] = decode(map, size, x, y);
        expect(nx).toBeCloseTo(0, 1);
        expect(ny).toBeCloseTo(0, 1);
        expect(nz).toBeCloseTo(1, 1);
      }
    }
  });

  it('tilts away from the top of a bump (x right, y to the canvas top)', () => {
    const size = 33;
    const c = 16;
    const h = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        h[y * size + x] = Math.exp(-((x - c) ** 2 + (y - c) ** 2) / 40);
      }
    }
    const map = normalMapFromHeight(h, size, 20);
    const at = (x: number, y: number): number[] => decode(map, size, x, y);
    expect(at(c + 4, c)[0]).toBeGreaterThan(0.1); // right of the peak: tilts right
    expect(at(c - 4, c)[0]).toBeLessThan(-0.1); // left: tilts left
    expect(at(c, c - 4)[1]).toBeGreaterThan(0.1); // above (smaller row): tilts up
    expect(at(c, c + 4)[1]).toBeLessThan(-0.1); // below: tilts down
    expect(Math.abs(at(c, c)[0]!)).toBeLessThan(0.02); // flat on the peak
  });
});

describe('boxBlur', () => {
  it('keeps a constant map and spreads a spike', () => {
    const size = 9;
    const flat = boxBlur(new Float32Array(size * size).fill(0.5), size, 2, 2);
    expect(flat.every((v) => Math.abs(v - 0.5) < 1e-6)).toBe(true);
    const spike = new Float32Array(size * size);
    spike[4 * size + 4] = 1;
    const out = boxBlur(spike, size, 1, 1);
    expect(out[4 * size + 4]).toBeCloseTo(1 / 9, 5);
    expect(out[3 * size + 3]).toBeCloseTo(1 / 9, 5);
    expect(out[2 * size + 2]).toBe(0);
  });
});

describe('surfaceMaps', () => {
  it('makes raised points brighter and smoother than recesses', () => {
    const h = Float32Array.from([0.9, 0.3]);
    const blurred = Float32Array.from([0.6, 0.6]);
    const { albedo, roughness } = surfaceMaps(h, blurred);
    expect(albedo[0]!).toBeGreaterThan(albedo[4]!);
    expect(roughness[0]!).toBeLessThan(roughness[4]!);
  });
});

describe('photoHeight', () => {
  it('maps bright to high inside the circle and flattens the corners', () => {
    const size = 32;
    const rgba = new Uint8ClampedArray(size * size * 4);
    for (let i = 0; i < size * size; i++) {
      const v = (i % size) * 8; // brighter to the right
      rgba.fill(v, i * 4, i * 4 + 3);
      rgba[i * 4 + 3] = 255;
    }
    const h = photoHeight(rgba, size);
    const row = 16 * size;
    expect(h[row + 28]!).toBeGreaterThan(h[row + 4]!);
    expect(Math.min(...h)).toBeGreaterThanOrEqual(0.2199);
    expect(Math.max(...h)).toBeLessThanOrEqual(0.9501);
    expect(h[0]).toBeCloseTo(0.6, 5); // corner, outside the coin
  });
});
