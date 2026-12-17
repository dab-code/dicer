// Coin face art as sculpted relief. Each face is painted as a greyscale
// height map on a canvas (white = high), then turned in JS into a tangent-space
// normal map, an albedo map (polished high points, dark patina in recesses)
// and a roughness map. The pixel math is in pure functions on typed arrays.
//
// Map orientation: row 0 of every map is the canvas top. The textures use
// flipY, so the canvas top is +v and the canvas right is +u. A normal map
// pixel stores (−∂h/∂u, −∂h/∂v, 1): +x points right, +y points to the canvas top.

export type CoinFaceArt = 'angel' | 'death';

/**
 * Map size in pixels (square). The art is drawn in 1024 design units and
 * scaled; 768 keeps the build of both faces near the phone time budget.
 */
export const COIN_ART_SIZE = 768;

// Metal colours (sRGB 0-255). For a copper coin use about
// polished [226, 150, 104] and patina [54, 30, 18].
export const METAL_POLISHED: readonly [number, number, number] = [224, 221, 211];
export const METAL_PATINA: readonly [number, number, number] = [52, 43, 34];
export const METAL_EDGE = '#a9a59b';

/** Slope gain of the normal map at 1024 px; it scales with the map size. */
const NORMAL_STRENGTH = 110;
/** Weight of (height − blurred height) in the polish term. */
const CAVITY_GAIN = 6;
/** Weight of the absolute height in the polish term. */
const HEIGHT_GAIN = 0.8;
const ROUGH_HIGH = 0.22;
const ROUGH_RECESS = 0.62;
const FIELD = 0.3; // height of the flat field

export interface CoinFaceMaps {
  size: number;
  /** Height 0-1, row 0 = canvas top. */
  height: Float32Array;
  /** RGBA bytes, ready for ImageData. */
  normal: Uint8ClampedArray;
  albedo: Uint8ClampedArray;
  roughness: Uint8ClampedArray;
}

// --- pure pixel math ------------------------------------------------------------

/** Deterministic PRNG (mulberry32): the art is the same on every load. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Separable box blur with clamped edges; `passes` ≥ 2 is close to a Gaussian. */
export function boxBlur(
  src: Float32Array,
  size: number,
  radius: number,
  passes: number,
): Float32Array {
  const a = Float32Array.from(src);
  const b = new Float32Array(src.length);
  const inv = 1 / (radius * 2 + 1);
  const last = size - 1;
  const sums = new Float32Array(size);
  for (let p = 0; p < passes; p++) {
    // along rows: one running sum per row
    for (let row = 0; row < size; row++) {
      const base = row * size;
      let sum = 0;
      for (let k = -radius; k <= radius; k++) sum += a[base + Math.min(last, Math.max(0, k))]!;
      for (let i = 0; i < size; i++) {
        b[base + i] = sum * inv;
        sum += a[base + Math.min(last, i + radius + 1)]! - a[base + Math.max(0, i - radius)]!;
      }
    }
    // along columns: a row of running sums, so memory is read in order
    sums.fill(0);
    for (let k = -radius; k <= radius; k++) {
      const base = Math.min(last, Math.max(0, k)) * size;
      for (let x = 0; x < size; x++) sums[x]! += b[base + x]!;
    }
    for (let y = 0; y < size; y++) {
      const out = y * size;
      const add = Math.min(last, y + radius + 1) * size;
      const sub = Math.max(0, y - radius) * size;
      for (let x = 0; x < size; x++) {
        a[out + x] = sums[x]! * inv;
        sums[x]! += b[add + x]! - b[sub + x]!;
      }
    }
  }
  return a;
}

/** Add smooth value noise with cells of `cell` px and amplitude `amp`. */
export function addValueNoise(
  h: Float32Array,
  size: number,
  cell: number,
  amp: number,
  rand: () => number,
): void {
  const g = Math.ceil(size / cell) + 2;
  const grid = new Float32Array(g * g);
  for (let i = 0; i < grid.length; i++) grid[i] = rand() * 2 - 1;
  for (let y = 0; y < size; y++) {
    const gy = y / cell;
    const y0 = Math.floor(gy);
    let ty = gy - y0;
    ty = ty * ty * (3 - 2 * ty);
    for (let x = 0; x < size; x++) {
      const gx = x / cell;
      const x0 = Math.floor(gx);
      let tx = gx - x0;
      tx = tx * tx * (3 - 2 * tx);
      const i = y0 * g + x0;
      const top = grid[i]! + (grid[i + 1]! - grid[i]!) * tx;
      const bot = grid[i + g]! + (grid[i + g + 1]! - grid[i + g]!) * tx;
      h[y * size + x]! += (top + (bot - top) * ty) * amp;
    }
  }
}

/**
 * Tangent-space normal map from a height map (Sobel, clamped edges).
 * x = −∂h/∂(right), y = +∂h/∂(row down) = −∂h/∂(up), z = 1, then normalised
 * and stored as (n + 1) / 2 in RGB, alpha 255.
 */
export function normalMapFromHeight(
  h: Float32Array,
  size: number,
  strength: number,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(size * size * 4);
  const last = size - 1;
  for (let y = 0; y < size; y++) {
    const ym = Math.max(0, y - 1) * size;
    const y0 = y * size;
    const yp = Math.min(last, y + 1) * size;
    for (let x = 0; x < size; x++) {
      const xm = Math.max(0, x - 1);
      const xp = Math.min(last, x + 1);
      const gx =
        (h[ym + xp]! + 2 * h[y0 + xp]! + h[yp + xp]! - h[ym + xm]! - 2 * h[y0 + xm]! - h[yp + xm]!) /
        8;
      const gy =
        (h[yp + xm]! + 2 * h[yp + x]! + h[yp + xp]! - h[ym + xm]! - 2 * h[ym + x]! - h[ym + xp]!) /
        8;
      const nx = -gx * strength;
      const ny = gy * strength;
      const inv = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      const o = (y0 + x) * 4;
      out[o] = (nx * inv * 0.5 + 0.5) * 255;
      out[o + 1] = (ny * inv * 0.5 + 0.5) * 255;
      out[o + 2] = (inv * 0.5 + 0.5) * 255;
      out[o + 3] = 255;
    }
  }
  return out;
}

/**
 * Albedo and roughness from the height and a blurred height. The polish term
 * is high on raised, convex points (bright, smooth metal) and low in recesses
 * (dark, rough patina): a cheap curvature and occlusion term.
 */
export function surfaceMaps(
  h: Float32Array,
  blurred: Float32Array,
): { albedo: Uint8ClampedArray; roughness: Uint8ClampedArray } {
  const n = h.length;
  const albedo = new Uint8ClampedArray(n * 4);
  const roughness = new Uint8ClampedArray(n * 4);
  const [pr, pg, pb] = METAL_POLISHED;
  const [dr, dg, db] = METAL_PATINA;
  for (let i = 0; i < n; i++) {
    let f = 0.5 + CAVITY_GAIN * (h[i]! - blurred[i]!) + HEIGHT_GAIN * (h[i]! - 0.5);
    f = f < 0 ? 0 : f > 1 ? 1 : f;
    f = f * f * (3 - 2 * f);
    const o = i * 4;
    albedo[o] = dr + (pr - dr) * f;
    albedo[o + 1] = dg + (pg - dg) * f;
    albedo[o + 2] = db + (pb - db) * f;
    albedo[o + 3] = 255;
    const r = (ROUGH_RECESS + (ROUGH_HIGH - ROUGH_RECESS) * f) * 255;
    roughness[o] = r;
    roughness[o + 1] = r;
    roughness[o + 2] = r;
    roughness[o + 3] = 255;
  }
  return { albedo, roughness };
}

/** One period of a reeded coin edge, `width` px wide and 4 px high (RGBA). */
export function reededEdgeNormal(width: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(width * 4 * 4);
  for (let x = 0; x < width; x++) {
    // h = cos(2πx/w): slope −sin, so nx = +sin
    const nx = Math.sin((2 * Math.PI * x) / width) * 0.8;
    const inv = 1 / Math.sqrt(nx * nx + 1);
    for (let y = 0; y < 4; y++) {
      const o = (y * width + x) * 4;
      out[o] = (nx * inv * 0.5 + 0.5) * 255;
      out[o + 1] = 128;
      out[o + 2] = (inv * 0.5 + 0.5) * 255;
      out[o + 3] = 255;
    }
  }
  return out;
}

// --- height painting (canvas, 1024 design units) -------------------------------

const C = 512; // centre in design units
const SERIF = `Georgia, 'Times New Roman', serif`;

const grey = (v: number, a = 1): string => {
  const n = Math.round(Math.min(1, Math.max(0, v)) * 255);
  return `rgba(${n},${n},${n},${a})`;
};

/** Radial dome: value `top` at (hx, hy), falling to `edge` at radius r around (x, y). */
function dome(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  top: number,
  edge: number,
  hx = x,
  hy = y,
): CanvasGradient {
  const g = ctx.createRadialGradient(hx, hy, 0, x, y, r);
  g.addColorStop(0, grey(top));
  g.addColorStop(0.55, grey(top - (top - edge) * 0.3));
  g.addColorStop(1, grey(edge));
  return g;
}

/** Soft blob that lifts (white) or sinks (black) the surface, with soft edges. */
function blob(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  lift: boolean,
  alpha: number,
  rotation = 0,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.scale(rx / ry, 1);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, ry);
  const v = lift ? 1 : 0;
  g.addColorStop(0, grey(v, alpha));
  g.addColorStop(1, grey(v, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, ry, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Irregular raised rim with a rounded profile. */
function rim(ctx: CanvasRenderingContext2D, rand: () => number): void {
  const p = [rand() * 6.3, rand() * 6.3, rand() * 6.3];
  const wobble = (a: number): number =>
    3.5 * Math.sin(3 * a + p[0]!) + 2.5 * Math.sin(7 * a + p[1]!) + 1.5 * Math.sin(13 * a + p[2]!);
  // base band out to the coin edge, under the wobbling profile
  ctx.strokeStyle = grey(0.5);
  ctx.lineWidth = 70;
  ctx.beginPath();
  ctx.arc(C, C, 502, 0, Math.PI * 2);
  ctx.stroke();
  const steps = 10;
  for (let k = 0; k <= steps; k++) {
    const t = k / steps;
    ctx.strokeStyle = grey(0.5 + 0.42 * Math.sin((t * Math.PI) / 2));
    ctx.lineWidth = 50 * (1 - t) + 3;
    ctx.beginPath();
    for (let i = 0; i <= 256; i++) {
      const a = (i / 256) * Math.PI * 2;
      const r = 488 + wobble(a);
      if (i === 0) ctx.moveTo(C + r * Math.cos(a), C + r * Math.sin(a));
      else ctx.lineTo(C + r * Math.cos(a), C + r * Math.sin(a));
    }
    ctx.closePath();
    ctx.stroke();
  }
}

/** One word in raised letters on an arc at the bottom, upright, read left to right. */
function bottomWord(ctx: CanvasRenderingContext2D, word: string): void {
  const r = 382;
  ctx.font = `700 118px ${SERIF}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const widths = [...word].map((ch) => ctx.measureText(ch).width + 14);
  let a = Math.PI / 2 + widths.reduce((s, w) => s + w, 0) / r / 2;
  [...word].forEach((ch, i) => {
    const w = widths[i]! / r;
    const mid = a - w / 2;
    ctx.save();
    ctx.translate(C + r * Math.cos(mid), C + r * Math.sin(mid));
    ctx.rotate(mid - Math.PI / 2);
    // a soft base under a crisp letter: a bevelled, raised look after the blur
    ctx.strokeStyle = grey(0.5);
    ctx.lineWidth = 10;
    ctx.lineJoin = 'round';
    ctx.strokeText(ch, 0, 0);
    ctx.fillStyle = grey(0.8);
    ctx.fillText(ch, 0, 0);
    ctx.restore();
    a -= w;
  });
}

/** Ground of dense hammered radial lines (Death side). */
function hammeredGround(ctx: CanvasRenderingContext2D, rand: () => number): void {
  ctx.fillStyle = grey(FIELD);
  ctx.fillRect(0, 0, 1024, 1024);
  ctx.lineCap = 'butt';
  const lines = 210;
  for (let i = 0; i < lines; i++) {
    const a = (i / lines) * Math.PI * 2 + (rand() - 0.5) * 0.012;
    const segments = 5;
    for (let s = 0; s < segments; s++) {
      const r0 = 40 + (s / segments) * 430;
      const r1 = 40 + ((s + 1) / segments) * 430 + 6;
      ctx.strokeStyle = grey(FIELD + (rand() - 0.35) * 0.09);
      ctx.lineWidth = 3 + rand() * 4;
      ctx.beginPath();
      ctx.moveTo(C + r0 * Math.cos(a), C + r0 * Math.sin(a));
      ctx.lineTo(C + r1 * Math.cos(a), C + r1 * Math.sin(a));
      ctx.stroke();
    }
  }
}

/** Ground of fine concentric rings and a bead ring (Angel side). */
function ringGround(ctx: CanvasRenderingContext2D, rand: () => number): void {
  ctx.fillStyle = grey(FIELD);
  ctx.fillRect(0, 0, 1024, 1024);
  ctx.lineWidth = 3.2;
  for (let r = 14; r < 466; r += 8) {
    ctx.strokeStyle = grey(FIELD + 0.04 + (rand() - 0.5) * 0.03);
    ctx.beginPath();
    ctx.arc(C, C, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  for (let i = 0; i < 84; i++) {
    const a = (i / 84) * Math.PI * 2;
    const x = C + 447 * Math.cos(a);
    const y = C + 447 * Math.sin(a);
    ctx.fillStyle = dome(ctx, x, y, 8, 0.75, 0.45, x - 2, y - 2);
    ctx.beginPath();
    ctx.arc(x, y, 8, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Bold front-view skull in high relief, about 58 % of the diameter tall. */
function skull(ctx: CanvasRenderingContext2D): void {
  // mandible (behind the upper skull)
  ctx.fillStyle = dome(ctx, C, 690, 150, 0.8, 0.6, C - 20, 680);
  ctx.beginPath();
  ctx.moveTo(388, 640);
  ctx.lineTo(636, 640);
  ctx.quadraticCurveTo(632, 720, 590, 748);
  ctx.quadraticCurveTo(C, 790, 434, 748);
  ctx.quadraticCurveTo(392, 720, 388, 640);
  ctx.fill();

  // cranium and face in one silhouette, lit from the upper left
  ctx.fillStyle = dome(ctx, C, 430, 330, 0.98, 0.62, 470, 340);
  ctx.beginPath();
  ctx.arc(C, 410, 240, Math.PI * 0.86, Math.PI * 0.14); // over the top
  ctx.quadraticCurveTo(746, 530, 720, 575); // right cheekbone
  ctx.quadraticCurveTo(660, 600, 640, 660); // down to the upper jaw
  ctx.lineTo(384, 660);
  ctx.quadraticCurveTo(364, 600, 304, 575);
  ctx.quadraticCurveTo(278, 530, 305, 520);
  ctx.closePath();
  ctx.fill();

  // temple hollows and a soft sagittal swell
  blob(ctx, 318, 450, 55, 80, false, 0.35);
  blob(ctx, 706, 450, 55, 80, false, 0.35);
  blob(ctx, C, 270, 70, 110, true, 0.18);

  // brow ridge and cheekbones
  for (const dir of [-1, 1]) {
    blob(ctx, C + 92 * dir, 432, 92, 34, true, 0.4, 0.12 * dir);
    blob(ctx, C + 178 * dir, 575, 58, 38, true, 0.35, -0.3 * dir);
  }

  // deep eye sockets with soft rims
  for (const dir of [-1, 1]) {
    ctx.save();
    ctx.translate(C + 94 * dir, 505);
    ctx.rotate(0.14 * dir);
    const g = ctx.createRadialGradient(0, 4, 0, 0, 0, 78);
    g.addColorStop(0, grey(0.3));
    g.addColorStop(0.62, grey(0.36));
    g.addColorStop(0.82, grey(0.5, 0.85));
    g.addColorStop(1, grey(0.6, 0));
    ctx.fillStyle = g;
    ctx.scale(1, 0.86);
    ctx.beginPath();
    ctx.arc(0, 0, 78, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // nose cavity: an inverted heart
  const ng = ctx.createRadialGradient(C, 605, 0, C, 600, 52);
  ng.addColorStop(0, grey(0.32));
  ng.addColorStop(0.7, grey(0.4));
  ng.addColorStop(1, grey(0.55, 0.2));
  ctx.fillStyle = ng;
  ctx.beginPath();
  ctx.moveTo(C, 552);
  ctx.quadraticCurveTo(C - 18, 590, C - 38, 618);
  ctx.quadraticCurveTo(C - 30, 640, C, 630);
  ctx.quadraticCurveTo(C + 30, 640, C + 38, 618);
  ctx.quadraticCurveTo(C + 18, 590, C, 552);
  ctx.fill();

  // teeth: an upper and a lower row of small domes with dark gaps
  ctx.fillStyle = grey(0.42);
  ctx.fillRect(408, 646, 208, 86);
  const teeth = 7;
  const tw = 208 / teeth;
  for (const [y0, y1] of [
    [648, 690],
    [692, 730],
  ] as const) {
    for (let i = 0; i < teeth; i++) {
      const x0 = 408 + i * tw + 2;
      const g = ctx.createLinearGradient(x0, 0, x0 + tw - 4, 0);
      g.addColorStop(0, grey(0.6));
      g.addColorStop(0.4, grey(0.82));
      g.addColorStop(1, grey(0.6));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.roundRect(x0, y0, tw - 4, y1 - y0, 11);
      ctx.fill();
    }
  }
}

/** One feather from (x0, y0) to (x1, y1): rounded tip, raised central ridge. */
function feather(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  width: number,
  top: number,
  edge: number,
): void {
  const length = Math.hypot(x1 - x0, y1 - y0);
  const r = width / 2;
  ctx.save();
  ctx.translate(x0, y0);
  ctx.rotate(Math.atan2(y1 - y0, x1 - x0));
  const g = ctx.createLinearGradient(0, -r, 0, r);
  g.addColorStop(0, grey(edge));
  g.addColorStop(0.42, grey(top));
  g.addColorStop(1, grey(edge - 0.08));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.6);
  ctx.lineTo(length - r, -r);
  ctx.arc(length - r, 0, r, -Math.PI / 2, Math.PI / 2);
  ctx.lineTo(0, r * 0.6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** Point at t on the quadratic curve p0 → p2 with control p1. */
function quadPoint(
  p0: readonly [number, number],
  p1: readonly [number, number],
  p2: readonly [number, number],
  t: number,
): [number, number] {
  const u = 1 - t;
  return [
    u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0],
    u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1],
  ];
}

/** Winged sun face: halo ring, two spread feathered wings, domed face disc. */
function wingedSun(ctx: CanvasRenderingContext2D): void {
  const cy = 430;
  // halo ring behind the wings, rounded profile
  for (let k = 0; k <= 6; k++) {
    const t = k / 6;
    ctx.strokeStyle = grey(0.5 + 0.22 * Math.sin((t * Math.PI) / 2));
    ctx.lineWidth = 30 * (1 - t) + 2;
    ctx.beginPath();
    ctx.arc(C, cy, 172, 0, Math.PI * 2);
    ctx.stroke();
  }

  // right wing (mirrored for the left), raised: flight feathers fan out from
  // an arm that runs out and up; their rounded tips lie on an arc inside the
  // bead ring. Two rows of shorter, higher coverts lie over their roots.
  const arm0 = [585, 455] as const;
  const arm1 = [705, 420] as const;
  const arm2 = [720, 285] as const;
  const feathers = 11;
  for (const dir of [1, -1]) {
    ctx.save();
    ctx.translate(C, 0);
    ctx.scale(dir, 1);
    ctx.translate(-C, 0);
    const rows = [
      { reach: 1, w: 60, top: 0.72, edge: 0.5 },
      { reach: 0.5, w: 64, top: 0.8, edge: 0.58 },
      { reach: 0.26, w: 66, top: 0.87, edge: 0.65 },
    ];
    for (const row of rows) {
      // from the wing tip to the body, so feathers near the body lie on top
      for (let i = feathers - 1; i >= 0; i--) {
        const t = 0.08 + (0.92 * i) / (feathers - 1);
        const [rx, ry] = quadPoint(arm0, arm1, arm2, t);
        const phi = 0.42 - 1.37 * t; // tip angle around the coin centre
        const tx = C + 405 * Math.cos(phi);
        const ty = C + 405 * Math.sin(phi);
        feather(ctx, rx, ry, rx + (tx - rx) * row.reach, ry + (ty - ry) * row.reach, row.w, row.top, row.edge);
      }
    }
    // the arm: a rounded ridge along the leading edge
    for (let k = 0; k <= 4; k++) {
      ctx.strokeStyle = grey(0.7 + 0.05 * k);
      ctx.lineWidth = 34 - 7 * k;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(arm0[0], arm0[1]);
      ctx.quadraticCurveTo(arm1[0], arm1[1], arm2[0], arm2[1]);
      ctx.stroke();
    }
    ctx.restore();
  }

  // face disc
  ctx.fillStyle = dome(ctx, C, cy, 120, 0.97, 0.7, 488, 400);
  ctx.beginPath();
  ctx.arc(C, cy, 120, 0, Math.PI * 2);
  ctx.fill();
  // calm classical face: brows, closed lids, nose ridge, lips
  for (const dir of [-1, 1]) {
    blob(ctx, C + 44 * dir, 398, 34, 14, true, 0.3);
    blob(ctx, C + 44 * dir, 424, 26, 10, false, 0.35);
  }
  ctx.lineCap = 'round';
  ctx.strokeStyle = grey(1, 0.25);
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.moveTo(C, 404);
  ctx.lineTo(C, 458);
  ctx.stroke();
  blob(ctx, C, 486, 24, 9, true, 0.25);
  ctx.strokeStyle = grey(0, 0.3);
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(C - 18, 480);
  ctx.lineTo(C + 18, 480);
  ctx.stroke();
}

/** Paint the height map of one face and read it as floats 0-1. */
export function paintCoinHeight(face: CoinFaceArt, size: number): Float32Array {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.scale(size / 1024, size / 1024);
  const rand = seededRandom(face === 'death' ? 13 : 29);
  if (face === 'death') {
    hammeredGround(ctx, rand);
    skull(ctx);
    bottomWord(ctx, 'MORS');
  } else {
    ringGround(ctx, rand);
    wingedSun(ctx);
    bottomWord(ctx, 'VITA');
  }
  rim(ctx, rand);
  const rgba = ctx.getImageData(0, 0, size, size).data;
  const h = new Float32Array(size * size);
  for (let i = 0; i < h.length; i++) h[i] = rgba[i * 4]! / 255;
  return h;
}

/** Full map set of one face: height, normal, albedo and roughness. */
export function buildCoinFace(face: CoinFaceArt, size = COIN_ART_SIZE): CoinFaceMaps {
  const k = size / 1024;
  // soften the 8-bit steps and the canvas edges into rounded forms
  const clean = boxBlur(paintCoinHeight(face, size), size, Math.max(1, Math.round(2 * k)), 2);
  // patina and polish follow the clean forms, so the noise does not mottle the colour
  const blurred = boxBlur(clean, size, Math.max(2, Math.round(12 * k)), 2);
  const { albedo, roughness } = surfaceMaps(clean, blurred);
  // struck, hand-cast surface in the normals: broad dents and fine grain
  const height = Float32Array.from(clean);
  const rand = seededRandom(face === 'death' ? 101 : 202);
  addValueNoise(height, size, 26 * k, 0.011, rand);
  addValueNoise(height, size, 7 * k, 0.005, rand);
  const normal = normalMapFromHeight(height, size, NORMAL_STRENGTH * k);
  return { size, height, normal, albedo, roughness };
}
