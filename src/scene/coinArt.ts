// Coin face art as sculpted relief. Each face is painted as a greyscale
// height map on a canvas (white = high), then turned in JS into a tangent-space
// normal map, an albedo map (polished high points, dark patina in recesses)
// and a roughness map. The pixel math is in pure functions on typed arrays.
//
// Map orientation: row 0 of every map is the canvas top. The textures use
// flipY, so the canvas top is +v and the canvas right is +u. A normal map
// pixel stores (−∂h/∂u, −∂h/∂v, 1): +x points right, +y points to the canvas top.

/** Life: heads, local +Y. Death: tails, local −Y. */
export type CoinFaceArt = 'life' | 'death';

/**
 * Map size in pixels (square). The art is drawn in 1024 design units and
 * scaled.
 */
export const COIN_ART_SIZE = 1024;

// Metal colours (sRGB 0-255). For a copper coin use about
// polished [226, 150, 104] and patina [54, 30, 18].
export const METAL_POLISHED: readonly [number, number, number] = [224, 221, 211];
export const METAL_PATINA: readonly [number, number, number] = [52, 43, 34];
export const METAL_EDGE = '#a9a59b';

/** Slope gain of the normal map at 1024 px; it scales with the map size. */
const NORMAL_STRENGTH = 110;
/** Weight of (height − blurred height) in the polish term. */
const CAVITY_GAIN = 7;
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
    let f = 0.42 + CAVITY_GAIN * (h[i]! - blurred[i]!) + HEIGHT_GAIN * (h[i]! - 0.5);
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
const FIELD_R = 484; // inside edge of the rim
const SERIF = `Georgia, 'Times New Roman', serif`;

type Point = readonly [number, number];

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

/** Stroke a path drawn by `path`, first as a dark groove, then as a light ridge. */
function engraved(ctx: CanvasRenderingContext2D, width: number, path: () => void): void {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.save();
  ctx.translate(width * 0.35, width * 0.45);
  ctx.strokeStyle = grey(0, 0.18);
  ctx.lineWidth = width * 0.7;
  ctx.beginPath();
  path();
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = grey(1, 0.5);
  ctx.lineWidth = width;
  ctx.beginPath();
  path();
  ctx.stroke();
}

/** Points of the quadratic curve p0 → p2 with control p1. */
function curve(p0: Point, p1: Point, p2: Point, n: number): Point[] {
  const pts: Point[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    pts.push([
      u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0],
      u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1],
    ]);
  }
  return pts;
}

/**
 * Tube along `pts` with a rounded profile lo → hi. The width steps from w0 to
 * w1 over two halves (a cheap taper: few strokes, so many branches stay fast).
 */
function ridge(
  ctx: CanvasRenderingContext2D,
  pts: readonly Point[],
  w0: number,
  w1: number,
  lo: number,
  hi: number,
): void {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const mid = Math.floor(pts.length / 2);
  const halves = [pts.slice(0, mid + 1), pts.slice(mid)];
  for (let k = 0; k <= 4; k++) {
    const t = k / 4;
    ctx.strokeStyle = grey(lo + (hi - lo) * Math.sin((t * Math.PI) / 2));
    halves.forEach((half, h) => {
      ctx.lineWidth = (h === 0 ? w0 * 0.75 + w1 * 0.25 : w0 * 0.25 + w1 * 0.75) * (1 - 0.8 * t);
      ctx.beginPath();
      ctx.moveTo(half[0]![0], half[0]![1]);
      for (const p of half) ctx.lineTo(p[0], p[1]);
      ctx.stroke();
    });
  }
}

/** Plain, narrow raised rim with a rounded profile. */
function rim(ctx: CanvasRenderingContext2D): void {
  ctx.strokeStyle = grey(0.55);
  ctx.lineWidth = 120;
  ctx.beginPath();
  ctx.arc(C, C, FIELD_R + 60, 0, Math.PI * 2);
  ctx.stroke();
  for (let k = 0; k <= 8; k++) {
    const t = k / 8;
    ctx.strokeStyle = grey(0.55 + 0.4 * Math.sin((t * Math.PI) / 2));
    ctx.lineWidth = 30 * (1 - t) + 2;
    ctx.beginPath();
    ctx.arc(C, C, 500, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/**
 * Ribbon banner along the rim, centred on angle `mid`, with a flat band, a
 * thin raised border on both edges, folded swallow-tail ends and raised
 * capitals. `top`: letters read from the outside (top arc), else from the
 * inside (bottom arc).
 */
function banner(ctx: CanvasRenderingContext2D, text: string, mid: number, span: number, top: boolean): void {
  const r0 = 392;
  const r1 = 478;
  const a0 = mid - span / 2;
  const a1 = mid + span / 2;
  const band = (ra: number, rb: number, from: number, to: number): void => {
    ctx.beginPath();
    ctx.arc(C, C, rb, from, to);
    ctx.arc(C, C, ra, to, from, true);
    ctx.closePath();
  };
  // folded ends: a lower tail behind each end, with a swallow-tail notch
  for (const [end, dir] of [
    [a0, -1],
    [a1, 1],
  ] as const) {
    const tail = 0.17;
    const e = end + dir * tail;
    const rm = (r0 + r1) / 2;
    ctx.fillStyle = grey(0.6);
    ctx.beginPath();
    ctx.arc(C, C, r1 - 8, end, e, dir < 0);
    ctx.lineTo(C + rm * Math.cos(e - dir * 0.06), C + rm * Math.sin(e - dir * 0.06));
    ctx.lineTo(C + (r0 + 8) * Math.cos(e), C + (r0 + 8) * Math.sin(e));
    ctx.arc(C, C, r0 + 8, e, end, dir > 0);
    ctx.closePath();
    ctx.fill();
    // crease where the ribbon folds under
    ctx.strokeStyle = grey(0.3);
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(C + r0 * Math.cos(end), C + r0 * Math.sin(end));
    ctx.lineTo(C + r1 * Math.cos(end), C + r1 * Math.sin(end));
    ctx.stroke();
  }
  ctx.fillStyle = grey(0.52);
  band(r0, r1, a0, a1);
  ctx.fill();
  // raised border lines on both edges
  ctx.strokeStyle = grey(0.9);
  ctx.lineWidth = 7;
  for (const r of [r0 + 9, r1 - 9]) {
    ctx.beginPath();
    ctx.arc(C, C, r, a0, a1);
    ctx.stroke();
  }
  // raised serif capitals, as large as the band allows
  const size = 60;
  ctx.font = `700 ${size}px ${SERIF}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = grey(0.88);
  const rt = (r0 + r1) / 2;
  const widths = [...text].map((ch) => ctx.measureText(ch).width + 3);
  const total = widths.reduce((sum, w) => sum + w, 0) / rt;
  let a = top ? mid - total / 2 : mid + total / 2;
  [...text].forEach((ch, i) => {
    const w = widths[i]! / rt;
    const am = top ? a + w / 2 : a - w / 2;
    ctx.save();
    ctx.translate(C + rt * Math.cos(am), C + rt * Math.sin(am));
    ctx.rotate(top ? am + Math.PI / 2 : am - Math.PI / 2);
    ctx.fillText(ch, 0, 0);
    ctx.restore();
    a += top ? w : -w;
  });
}

/** Clip later drawing to the field inside the rim. */
function clipField(ctx: CanvasRenderingContext2D): void {
  ctx.beginPath();
  ctx.arc(C, C, FIELD_R + 6, 0, Math.PI * 2);
  ctx.clip();
}

// --- Death side ------------------------------------------------------------------

/** Lobed, serrated vine leaf with incised veins; `top` sets its height. */
function leaf(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, angle: number, top: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  const cx = size * 0.55; // leaf centre along the axis from the stem point
  const lobes = [0, 1.05, -1.05, 2.05, -2.05];
  ctx.beginPath();
  for (let i = 0; i <= 96; i++) {
    const th = -Math.PI + (i / 96) * Math.PI * 2;
    let r = 0.58;
    for (const l of lobes) r += 0.4 * Math.exp(-(((th - l) / 0.36) ** 2)) * (Math.abs(l) > 2 ? 0.7 : 1);
    r *= 1 - 0.55 * Math.exp(-(((Math.abs(th) - Math.PI) / 0.4) ** 2)); // notch at the stem
    r *= 1 + 0.04 * Math.sin(th * 30); // serrated edge
    const px = cx + size * r * Math.cos(th);
    const py = size * r * Math.sin(th);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = dome(ctx, cx, 0, size, top, top - 0.24, cx - size * 0.2, -size * 0.25);
  ctx.fill();
  // incised veins from the stem point to each lobe, with side veins
  ctx.strokeStyle = grey(0, 0.4);
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(2.5, size * 0.05);
  for (const l of lobes) {
    const len = size * (Math.abs(l) > 2 ? 0.7 : 0.95);
    const ex = cx + len * Math.cos(l);
    const ey = len * Math.sin(l);
    ctx.beginPath();
    ctx.moveTo(size * 0.12, 0);
    ctx.lineTo(ex, ey);
    for (const f of [0.45, 0.7]) {
      const mx = size * 0.12 + (ex - size * 0.12) * f;
      const my = ey * f;
      ctx.moveTo(mx, my);
      ctx.lineTo(mx + size * 0.2 * Math.cos(l + 0.7), my + size * 0.2 * Math.sin(l + 0.7));
      ctx.moveTo(mx, my);
      ctx.lineTo(mx + size * 0.2 * Math.cos(l - 0.7), my + size * 0.2 * Math.sin(l - 0.7));
    }
    ctx.stroke();
  }
  ctx.restore();
}

/** Small five-petal flower. */
function flower(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, turn: number): void {
  for (let i = 0; i < 5; i++) {
    const a = turn + (i / 5) * Math.PI * 2;
    const px = x + r * 0.55 * Math.cos(a);
    const py = y + r * 0.55 * Math.sin(a);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(a);
    ctx.fillStyle = dome(ctx, 0, 0, r * 0.55, 0.86, 0.6);
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.55, r * 0.38, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = dome(ctx, x, y, r * 0.3, 0.95, 0.7);
  ctx.beginPath();
  ctx.arc(x, y, r * 0.3, 0, Math.PI * 2);
  ctx.fill();
}

/** Open rose: rings of overlapping cupped petals around a spiral bud. */
function rose(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, turn: number): void {
  const rings = [
    { n: 6, rin: 0.42, rout: 1, top: 0.72 },
    { n: 5, rin: 0.24, rout: 0.7, top: 0.8 },
    { n: 4, rin: 0.1, rout: 0.44, top: 0.88 },
  ];
  rings.forEach((ring, k) => {
    for (let i = 0; i < ring.n; i++) {
      const a = turn + k * 0.5 + (i / ring.n) * Math.PI * 2;
      const rm = (r * (ring.rin + ring.rout)) / 2;
      const half = (r * (ring.rout - ring.rin)) / 2;
      ctx.save();
      ctx.translate(x + rm * Math.cos(a), y + rm * Math.sin(a));
      ctx.rotate(a);
      // the petal lip curls up: highest near its outer edge
      const g = ctx.createLinearGradient(-half, 0, half, 0);
      g.addColorStop(0, grey(ring.top - 0.28));
      g.addColorStop(0.75, grey(ring.top));
      g.addColorStop(1, grey(ring.top - 0.12));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, 0, half, rm * Math.sin(Math.PI / ring.n) * 1.25 + 4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  });
  // spiral bud
  ctx.fillStyle = dome(ctx, x, y, r * 0.16, 0.95, 0.75);
  ctx.beginPath();
  ctx.arc(x, y, r * 0.16, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = grey(0, 0.4);
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let i = 0; i <= 20; i++) {
    const a = turn + (i / 20) * Math.PI * 3;
    const rr = r * 0.15 * (i / 20);
    if (i === 0) ctx.moveTo(x + rr * Math.cos(a), y + rr * Math.sin(a));
    else ctx.lineTo(x + rr * Math.cos(a), y + rr * Math.sin(a));
  }
  ctx.stroke();
}

/** Small clock dial: raised bezel, tick strokes, two hands, centre boss. */
function clock(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.fillStyle = grey(0.62);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  for (let k = 0; k <= 5; k++) {
    const t = k / 5;
    ctx.strokeStyle = grey(0.62 + 0.3 * Math.sin((t * Math.PI) / 2));
    ctx.lineWidth = 16 * (1 - t) + 2;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.strokeStyle = grey(0.35);
  ctx.lineCap = 'butt';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const long = i % 3 === 0;
    ctx.lineWidth = long ? 5 : 3;
    ctx.beginPath();
    ctx.moveTo(x + (r - 12) * Math.cos(a), y + (r - 12) * Math.sin(a));
    ctx.lineTo(x + (r - (long ? 26 : 20)) * Math.cos(a), y + (r - (long ? 26 : 20)) * Math.sin(a));
    ctx.stroke();
  }
  ctx.strokeStyle = grey(0.9);
  ctx.lineCap = 'round';
  for (const [a, len, w] of [
    [-Math.PI / 2 - 0.5, 0.42, 7],
    [-Math.PI / 2 + 0.05, 0.62, 5],
  ] as const) {
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + r * len * Math.cos(a), y + r * len * Math.sin(a));
    ctx.stroke();
  }
  ctx.fillStyle = dome(ctx, x, y, 8, 0.98, 0.8);
  ctx.beginPath();
  ctx.arc(x, y, 8, 0, Math.PI * 2);
  ctx.fill();
}

/** Mirror `draw` about the vertical centre line: right side as drawn, then the left. */
function mirrored(ctx: CanvasRenderingContext2D, draw: () => void): void {
  for (const dir of [1, -1]) {
    ctx.save();
    ctx.translate(C, 0);
    ctx.scale(dir, 1);
    ctx.translate(-C, 0);
    draw();
    ctx.restore();
  }
}

/** Leafy branches beside the skull, two roses and a clock dial at the bottom. */
function deathFoliage(ctx: CanvasRenderingContext2D, rand: () => number): void {
  // right side drawn in design units, mirrored with small random changes
  for (const dir of [1, -1]) {
    ctx.save();
    ctx.translate(C, 0);
    ctx.scale(dir, 1);
    ctx.translate(-C, 0);
    // stem from the rose up along the rim
    const stem = curve([720, 760], [910, 560], [760, 210], 14);
    ridge(ctx, stem, 16, 9, 0.48, 0.66);
    // leaves along the stem, back ones first and lower
    const spots: [number, number, number, number][] = [
      [790, 250, 70, -1.6],
      [880, 330, 84, -0.6],
      [790, 380, 78, -2.2],
      [930, 460, 80, 0.1],
      [820, 500, 86, -2.8],
      [900, 600, 84, 0.5],
      [800, 620, 76, 2.6],
      [860, 720, 74, 1.0],
      [760, 740, 60, 2.2],
      [850, 420, 66, -1.2],
      [760, 520, 56, 3.0],
    ];
    spots.forEach(([x, y, size, angle], i) => {
      const jitter = (rand() - 0.5) * 0.3;
      leaf(ctx, x + (rand() - 0.5) * 10, y + (rand() - 0.5) * 10, size, angle + jitter, 0.58 + (i % 4) * 0.06);
    });
    flower(ctx, 900, 520, 30, rand());
    flower(ctx, 770, 450, 26, rand());
    flower(ctx, 840, 660, 26, rand());
    flower(ctx, 850, 260, 24, rand());
    ctx.restore();
  }
  rose(ctx, 300, 828, 88, 0.3);
  rose(ctx, 724, 828, 88, 1.1);
  clock(ctx, C, 896, 58);
}

/** Scrollwork curl: a spiral of `turns` turns from radius r to 0. */
function curl(x: number, y: number, r: number, start: number, turns: number, dir: number): Point[] {
  const pts: Point[] = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    const a = start + dir * t * turns * Math.PI * 2;
    const rr = r * (1 - t * 0.85);
    pts.push([x + rr * Math.cos(a), y + rr * Math.sin(a)]);
  }
  return pts;
}

/** Symmetric raised filigree on the forehead and cranium. */
function skullScrolls(ctx: CanvasRenderingContext2D): void {
  const line = (pts: readonly Point[]) => (): void => {
    ctx.moveTo(pts[0]![0], pts[0]![1]);
    for (const p of pts) ctx.lineTo(p[0], p[1]);
  };
  // centre: a teardrop with a stem
  engraved(ctx, 13, () => {
    ctx.moveTo(C, 385);
    ctx.lineTo(C, 300);
    ctx.moveTo(C, 300);
    ctx.bezierCurveTo(C + 26, 270, C + 16, 232, C, 214);
    ctx.bezierCurveTo(C - 16, 232, C - 26, 270, C, 300);
  });
  mirrored(ctx, () => {
    // S-scroll from the centre out to a curl, and a second curl above it
    const s1 = curve([C + 6, 380], [C + 70, 380], [C + 96, 330], 10);
    engraved(ctx, 13, line(s1));
    engraved(ctx, 13, line(curl(C + 96, 300, 30, Math.PI / 2, 0.9, -1)));
    const s2 = curve([C + 10, 300], [C + 60, 250], [C + 130, 250], 10);
    engraved(ctx, 12, line(s2));
    engraved(ctx, 12, line(curl(C + 150, 268, 24, -Math.PI / 2, 0.9, 1)));
    const s3 = curve([C + 120, 360], [C + 175, 345], [C + 185, 300], 8);
    engraved(ctx, 11, line(s3));
    engraved(ctx, 11, line(curl(C + 168, 300, 17, 0, 0.8, -1)));
    // upper scrolls over the crown
    const s4 = curve([C + 8, 214], [C + 50, 186], [C + 96, 200], 8);
    engraved(ctx, 11, line(s4));
    engraved(ctx, 11, line(curl(C + 104, 222, 20, -Math.PI / 2, 0.85, 1)));
    const s5 = curve([C + 150, 300], [C + 200, 250], [C + 186, 205], 8);
    engraved(ctx, 10, line(s5));
    engraved(ctx, 10, line(curl(C + 162, 210, 18, 0, 0.85, -1)));
    // small leaves of the scroll
    blob(ctx, C + 60, 345, 16, 8, true, 0.35, -0.6);
    blob(ctx, C + 40, 266, 14, 7, true, 0.35, 0.8);
    blob(ctx, C + 130, 330, 13, 7, true, 0.35, -1.2);
    blob(ctx, C + 85, 222, 15, 7, true, 0.35, 0.3);
  });
}

/** Realistic front-view skull with lower jaw, about 62 % of the diameter tall. */
function skull(ctx: CanvasRenderingContext2D): void {
  // mandible behind the cranium: jaw angles, body and a broad chin
  ctx.fillStyle = dome(ctx, C, 720, 200, 0.86, 0.62, 480, 700);
  ctx.beginPath();
  ctx.moveTo(C + 175, 590);
  ctx.quadraticCurveTo(C + 182, 690, C + 160, 728); // ramus down to the jaw angle
  ctx.quadraticCurveTo(C + 120, 790, C + 60, 806); // body to the chin
  ctx.quadraticCurveTo(C, 822, C - 60, 806);
  ctx.quadraticCurveTo(C - 120, 790, C - 160, 728);
  ctx.quadraticCurveTo(C - 182, 690, C - 175, 590);
  ctx.closePath();
  ctx.fill();
  blob(ctx, C, 790, 52, 22, true, 0.3); // chin
  // dark space between the ramus and the upper jaw
  mirrored(ctx, () => blob(ctx, C + 150, 650, 26, 52, false, 0.55));

  // cranium: wide at the temples, a flatter top, narrowing under the cheekbones
  ctx.fillStyle = dome(ctx, C, 420, 340, 0.97, 0.64, 470, 290);
  ctx.beginPath();
  ctx.moveTo(C, 168);
  ctx.bezierCurveTo(C + 150, 166, C + 236, 220, C + 240, 340);
  ctx.quadraticCurveTo(C + 244, 430, C + 214, 488); // temple down to the brow end
  ctx.quadraticCurveTo(C + 236, 530, C + 228, 560); // cheekbone flares out
  ctx.quadraticCurveTo(C + 196, 600, C + 150, 612); // under the cheekbone
  ctx.quadraticCurveTo(C + 128, 650, C + 122, 690); // side of the upper jaw
  ctx.lineTo(C - 122, 690);
  ctx.quadraticCurveTo(C - 128, 650, C - 150, 612);
  ctx.quadraticCurveTo(C - 196, 600, C - 228, 560);
  ctx.quadraticCurveTo(C - 236, 530, C - 214, 488);
  ctx.quadraticCurveTo(C - 244, 430, C - 240, 340);
  ctx.bezierCurveTo(C - 236, 220, C - 150, 166, C, 168);
  ctx.fill();

  skullScrolls(ctx);

  mirrored(ctx, () => {
    blob(ctx, C + 212, 470, 30, 60, false, 0.35); // temple hollow
    blob(ctx, C + 92, 440, 100, 30, true, 0.5, 0.1); // heavy brow ridge
    blob(ctx, C + 165, 566, 70, 30, true, 0.55, -0.35); // cheekbone
    blob(ctx, C + 150, 616, 50, 22, false, 0.5, -0.3); // hollow under it
    blob(ctx, C + 120, 650, 30, 40, false, 0.3); // side of the upper jaw
  });
  blob(ctx, C, 450, 30, 30, true, 0.35); // glabella
  blob(ctx, C, 512, 18, 34, true, 0.3); // nasal bones

  // eye sockets: rounded rectangles, wider than tall, tilted down outward;
  // a sharp upper rim, a soft lower rim, deepest at the inner upper corner
  mirrored(ctx, () => {
    ctx.save();
    ctx.translate(C + 98, 508);
    ctx.rotate(0.24);
    ctx.scale(1.08, 1.08);
    const g = ctx.createRadialGradient(-24, -22, 0, 0, 0, 84);
    g.addColorStop(0, grey(0.08));
    g.addColorStop(0.6, grey(0.17));
    g.addColorStop(1, grey(0.36));
    ctx.fillStyle = g;
    // organic orbit: higher at the inner top, squarer at the outer bottom
    const orbit: Point[] = [
      [-62, -40],
      [-14, -54],
      [44, -44],
      [70, -10],
      [62, 36],
      [12, 50],
      [-46, 44],
      [-70, 6],
    ];
    ctx.beginPath();
    orbit.forEach((p, i) => {
      const q = orbit[(i + 1) % orbit.length]!;
      const m: Point = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      if (i === 0) {
        const last = orbit[orbit.length - 1]!;
        ctx.moveTo((last[0] + p[0]) / 2, (last[1] + p[1]) / 2);
      }
      ctx.quadraticCurveTo(p[0], p[1], m[0], m[1]);
    });
    ctx.closePath();
    ctx.fill();
    // the brow overhang: shadow under the upper rim
    blob(ctx, -6, -40, 64, 14, false, 0.4);
    // soften the lower rim into the cheek
    const s = ctx.createLinearGradient(0, 20, 0, 70);
    s.addColorStop(0, grey(0.36, 0));
    s.addColorStop(0.5, grey(0.45, 0.5));
    s.addColorStop(1, grey(0.6, 0));
    ctx.fillStyle = s;
    ctx.fillRect(-66, 22, 132, 48);
    ctx.restore();
  });

  // nose: a pear-shaped cavity with a septum ridge at the bottom
  const ng = ctx.createRadialGradient(C, 600, 0, C, 595, 56);
  ng.addColorStop(0, grey(0.12));
  ng.addColorStop(0.75, grey(0.22));
  ng.addColorStop(1, grey(0.4));
  ctx.fillStyle = ng;
  ctx.beginPath();
  ctx.moveTo(C, 548);
  ctx.bezierCurveTo(C + 16, 565, C + 42, 600, C + 36, 624);
  ctx.quadraticCurveTo(C + 20, 640, C, 630);
  ctx.quadraticCurveTo(C - 20, 640, C - 36, 624);
  ctx.bezierCurveTo(C - 42, 600, C - 16, 565, C, 548);
  ctx.fill();
  ctx.strokeStyle = grey(0.5);
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(C, 614);
  ctx.lineTo(C, 632);
  ctx.stroke();

  // teeth: a closed grin, upper and lower rows of rounded, slightly uneven teeth
  ctx.fillStyle = grey(0.18);
  ctx.beginPath();
  ctx.moveTo(C - 112, 650);
  ctx.quadraticCurveTo(C, 672, C + 112, 650);
  ctx.quadraticCurveTo(C + 130, 690, C + 108, 730);
  ctx.quadraticCurveTo(C, 772, C - 108, 730);
  ctx.quadraticCurveTo(C - 130, 690, C - 112, 650);
  ctx.fill();
  const rand = seededRandom(7);
  const teeth = 10;
  for (const [row, h] of [
    [0, 50],
    [1, 42],
  ] as const) {
    let x = C - 120;
    const widths = Array.from({ length: teeth }, (_, i) => {
      const d = Math.abs(i - (teeth - 1) / 2);
      return 30 - d * 1.6;
    });
    const scale = 240 / widths.reduce((s, w) => s + w, 0);
    widths.forEach((w0) => {
      const w = w0 * scale;
      const cx = x + w / 2;
      const arc = 0.0017 * (cx - C) ** 2; // dental arch curves up at the sides
      const bite = 712 - arc; // the rows meet on the bite line
      const th = h * (1 - Math.abs(cx - C) / 420) + (rand() - 0.5) * 5;
      const g = ctx.createLinearGradient(cx - w / 2, 0, cx + w / 2, 0);
      g.addColorStop(0, grey(0.6));
      g.addColorStop(0.42, grey(0.86));
      g.addColorStop(1, grey(0.56));
      ctx.fillStyle = g;
      ctx.beginPath();
      const rr = (w - 3) / 2;
      if (row === 0) ctx.roundRect(cx - w / 2 + 1.5, bite - th - 1, w - 3, th, [6, 6, rr, rr]);
      else ctx.roundRect(cx - w / 2 + 1.5, bite + 1, w - 3, th, [rr, rr, 6, 6]);
      ctx.fill();
      // root fading into the bone
      const ry = row === 0 ? bite - th - 4 : bite + th + 4;
      blob(ctx, cx, ry, w * 0.3, 18, true, 0.25);
      x += w;
    });
  }
  // the bite line between the rows
  ctx.strokeStyle = grey(0.15);
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(C - 120, 688);
  ctx.quadraticCurveTo(C, 736, C + 120, 688);
  ctx.stroke();
}

// --- Life side -------------------------------------------------------------------

/** Ground of fine concentric rings. */
function ringGround(ctx: CanvasRenderingContext2D, rand: () => number): void {
  ctx.fillStyle = grey(FIELD);
  ctx.fillRect(0, 0, 1024, 1024);
  ctx.lineWidth = 3.2;
  for (let r = 14; r < FIELD_R; r += 8) {
    ctx.strokeStyle = grey(FIELD + 0.03 + (rand() - 0.5) * 0.03);
    ctx.beginPath();
    ctx.arc(C, C, r, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/** Horizon: small sharp peaks, a few stars and a band of water ripples. */
function horizon(ctx: CanvasRenderingContext2D, rand: () => number): void {
  const base = 612;
  // a far and a near jagged range: a dark mass with a lit face on the left
  // slope of each peak
  for (const [lit, shade, minH, maxH] of [
    [0.48, 0.38, 20, 70],
    [0.6, 0.44, 30, 115],
  ] as const) {
    const sky: Point[] = [[0, base]];
    for (let x = 10, up = true; x < 1024; x += 14 + rand() * 26, up = !up) {
      sky.push([x, up ? base - minH - rand() * (maxH - minH) : base - 6 - rand() * minH]);
    }
    sky.push([1024, base]);
    ctx.fillStyle = grey(shade);
    ctx.beginPath();
    for (const p of sky) ctx.lineTo(p[0], p[1]);
    ctx.fill();
    ctx.fillStyle = grey(lit);
    for (let i = 1; i < sky.length - 1; i++) {
      const [px, py] = sky[i]!;
      const [vx, vy] = sky[i - 1]!;
      if (py >= vy) continue; // not a peak seen from the left
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(vx, vy);
      ctx.lineTo(vx + (px - vx) * 0.6, base);
      ctx.fill();
    }
  }
  for (const [x, y] of [
    [170, 470],
    [260, 500],
    [800, 480],
    [880, 515],
    [340, 470],
    [690, 500],
  ] as const) {
    ctx.fillStyle = dome(ctx, x, y, 6, 0.75, 0.4);
    ctx.beginPath();
    ctx.arc(x, y, 6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.lineCap = 'round';
  for (let y = base + 10; y < base + 66; y += 11) {
    for (let x = 30 + rand() * 30; x < 1000; x += 60 + rand() * 30) {
      ctx.strokeStyle = grey(0.42);
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + 18, y - 4, x + 36, y);
      ctx.stroke();
    }
  }
}

/** Leaf clump: a low dome covered with small stippled bumps. */
function clump(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rand: () => number): void {
  ctx.fillStyle = dome(ctx, x, y, r, 0.78, 0.58, x - r * 0.3, y - r * 0.35);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < 22; i++) {
    const a = rand() * Math.PI * 2;
    const d = r * Math.sqrt(rand()) * 0.85;
    const br = r * (0.13 + rand() * 0.08);
    const px = x + d * Math.cos(a);
    const py = y + d * Math.sin(a);
    const top = 0.84 - (d / r) * 0.14;
    ctx.fillStyle = dome(ctx, px, py, br, top, top - 0.16, px - br * 0.3, py - br * 0.3);
    ctx.beginPath();
    ctx.arc(px, py, br, 0, Math.PI * 2);
    ctx.fill();
  }
}

interface Twig {
  pts: Point[];
  w: number;
  depth: number;
}

/**
 * Seeded recursive branching: each branch is a curved, tapered segment; its
 * children spread around its direction. `clampUp` keeps crown branches
 * pointing up (an umbrella crown); roots point down.
 */
function grow(
  out: Twig[],
  x: number,
  y: number,
  angle: number,
  length: number,
  width: number,
  depth: number,
  up: boolean,
  rand: () => number,
): void {
  const bend = (rand() - 0.5) * 0.7;
  const ex = x + length * Math.cos(angle);
  const ey = y + length * Math.sin(angle);
  const mx = (x + ex) / 2 + length * 0.25 * Math.cos(angle + Math.PI / 2) * bend;
  const my = (y + ey) / 2 + length * 0.25 * Math.sin(angle + Math.PI / 2) * bend;
  out.push({ pts: curve([x, y], [mx, my], [ex, ey], 8), w: width, depth });
  if (depth === 0) return;
  const kids = rand() < 0.4 ? 3 : 2;
  for (let i = 0; i < kids; i++) {
    let a = angle + (kids === 2 ? (i - 0.5) * 0.9 : (i - 1) * 0.7) + (rand() - 0.5) * 0.3;
    // crown spreads wide and flat, roots fan downward
    if (up) a = Math.min(-0.12, Math.max(-Math.PI + 0.12, a + (a < -Math.PI / 2 ? -0.12 : 0.12)));
    else a = Math.min(Math.PI - 0.25, Math.max(0.25, a));
    grow(out, ex, ey, a, length * (0.7 + rand() * 0.12), width * 0.62, depth - 1, up, rand);
  }
}

/** Tree of Life: twisted trunk, umbrella crown of leaf clumps, fanning roots. */
function treeOfLife(ctx: CanvasRenderingContext2D, rand: () => number): void {
  const baseX = 490;
  const baseY = 700;
  const topX = 524;
  const topY = 432;
  // roots under everything else
  const roots: Twig[] = [];
  for (const [a, len] of [
    [0.45, 84],
    [0.9, 90],
    [1.3, 86],
    [1.8, 86],
    [2.25, 90],
    [2.7, 84],
  ] as const) {
    grow(roots, baseX + Math.cos(a) * 40, baseY, a, len, 34, 3, false, rand);
  }
  for (const t of roots) ridge(ctx, t.pts, t.w, t.w * 0.7, 0.5, 0.78);

  // crown branches
  const crown: Twig[] = [];
  for (const [a, len, w] of [
    [-2.8, 150, 44],
    [-2.3, 145, 46],
    [-1.8, 135, 48],
    [-1.3, 135, 48],
    [-0.85, 145, 46],
    [-0.35, 150, 44],
  ] as const) {
    grow(crown, topX, topY, a, len, w, 3, true, rand);
  }
  for (const t of crown) ridge(ctx, t.pts, t.w, t.w * 0.7, 0.5, 0.8);

  // trunk: several strands twisting around each other, bark ridges along them
  const strands = 5;
  for (let s = 0; s < strands; s++) {
    const pts: Point[] = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      const cx = baseX + (topX - baseX) * t + 34 * Math.sin(t * Math.PI * 1.2);
      const cy = baseY + (topY - baseY) * t;
      const half = 62 - 30 * t; // trunk narrows upward
      const phase = (s / strands) * Math.PI * 2 + t * Math.PI * 2.4;
      pts.push([cx + half * 0.7 * Math.sin(phase), cy]);
    }
    ridge(ctx, pts, 40, 22, 0.55, 0.9);
  }
  // flared foot where the roots start
  blob(ctx, baseX, baseY + 6, 80, 26, true, 0.45);

  // leaf clumps on the branch ends and some forks, so the branches show between
  for (const t of crown) {
    const [x, y] = t.pts[t.pts.length - 1]!;
    if (t.depth === 0) clump(ctx, x, y, 46, rand);
    else if (t.depth === 1) clump(ctx, x, y, 36, rand);
  }
}

/** Paint the height map of one face and read it as floats 0-1. */
export function paintCoinHeight(face: CoinFaceArt, size: number): Float32Array {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.scale(size / 1024, size / 1024);
  const rand = seededRandom(face === 'death' ? 13 : 29);
  ctx.save();
  clipField(ctx);
  if (face === 'death') {
    ctx.fillStyle = grey(FIELD);
    ctx.fillRect(0, 0, 1024, 1024);
    deathFoliage(ctx, rand);
    // the skull fills the field from the banner to the clock
    ctx.translate(C, 480);
    ctx.scale(1.1, 1.1);
    ctx.translate(-C, -480);
    skull(ctx);
  } else {
    ringGround(ctx, rand);
    horizon(ctx, rand);
    treeOfLife(ctx, rand);
  }
  ctx.restore();
  rim(ctx);
  if (face === 'death') banner(ctx, 'MEMENTO MORI', -Math.PI / 2, 1.85, true);
  else banner(ctx, 'MEMENTO VIVERE', Math.PI / 2, 2.1, false);
  const rgba = ctx.getImageData(0, 0, size, size).data;
  const h = new Float32Array(size * size);
  for (let i = 0; i < h.length; i++) h[i] = rgba[i * 4]! / 255;
  return h;
}

interface MapOptions {
  /** Normal-map slope gain at 1024 px. */
  strength: number;
  /** Blur radius at 1024 px that rounds the forms. */
  smooth: number;
  /** Weight of the cavity (curvature) term in the albedo, 0-1. */
  cavity: number;
  /** Seed of a hand-cast surface noise in the normals, or null for none. */
  noiseSeed: number | null;
}

/** Maps from a raw height map; patina and polish follow the clean height. */
function mapsFromHeight(raw: Float32Array, size: number, o: MapOptions): CoinFaceMaps {
  const k = size / 1024;
  const clean = boxBlur(raw, size, Math.max(1, Math.round(o.smooth * k)), 2);
  const blurred = boxBlur(clean, size, Math.max(2, Math.round(12 * k)), 2);
  if (o.cavity < 1) for (let i = 0; i < blurred.length; i++) blurred[i] = clean[i]! + (blurred[i]! - clean[i]!) * o.cavity;
  const { albedo, roughness } = surfaceMaps(clean, blurred);
  const height = Float32Array.from(clean);
  if (o.noiseSeed !== null) {
    const rand = seededRandom(o.noiseSeed);
    addValueNoise(height, size, 26 * k, 0.011, rand);
    addValueNoise(height, size, 7 * k, 0.005, rand);
  }
  const normal = normalMapFromHeight(height, size, o.strength * k);
  return { size, height, normal, albedo, roughness };
}

/** Full map set of one code-drawn face: height, normal, albedo and roughness. */
export function buildCoinFace(face: CoinFaceArt, size = COIN_ART_SIZE): CoinFaceMaps {
  return mapsFromHeight(paintCoinHeight(face, size), size, {
    strength: NORMAL_STRENGTH,
    smooth: 2,
    cavity: 1,
    noiseSeed: face === 'death' ? 101 : 202,
  });
}

// --- photo faces (private, local-only builds) ------------------------------------

/** Height level of everything outside the coin circle (never shown). */
const PHOTO_OUTSIDE = 0.6;
// Photo relief is noisier than painted relief: more blur, a lower normal
// strength, and half the cavity term (the photo already has its shading).
const PHOTO_MAPS: MapOptions = { strength: 45, smooth: 3, cavity: 0.5, noiseSeed: null };

/**
 * Height from a square coin photo (RGBA): luminance, as on an antique-silver
 * coin bright = high and dark = recess. Levels are stretched between the 2nd
 * and 98th percentile inside the coin circle; outside it is a flat level.
 */
export function photoHeight(rgba: Uint8ClampedArray, size: number): Float32Array {
  const n = size * size;
  const lum = new Float32Array(n);
  const inside = new Uint8Array(n);
  const hist = new Uint32Array(256);
  const c = (size - 1) / 2;
  const r2 = (size / 2) ** 2 * 0.98;
  let count = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const l = 0.299 * rgba[i * 4]! + 0.587 * rgba[i * 4 + 1]! + 0.114 * rgba[i * 4 + 2]!;
      lum[i] = l;
      if ((x - c) ** 2 + (y - c) ** 2 <= r2) {
        inside[i] = 1;
        hist[Math.min(255, Math.round(l))]!++;
        count++;
      }
    }
  }
  const level = (q: number): number => {
    let acc = 0;
    for (let v = 0; v < 256; v++) {
      acc += hist[v]!;
      if (acc >= q * count) return v;
    }
    return 255;
  };
  const lo = level(0.02);
  const hi = Math.max(lo + 1, level(0.98));
  const h = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    if (!inside[i]) {
      h[i] = PHOTO_OUTSIDE;
      continue;
    }
    const t = Math.min(1, Math.max(0, (lum[i]! - lo) / (hi - lo)));
    h[i] = 0.22 + 0.73 * t; // the same range as the painted faces
  }
  return h;
}

/** Full map set of one face from a square, centred coin photo. */
export function buildPhotoFace(image: CanvasImageSource, size = COIN_ART_SIZE): CoinFaceMaps {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(image, 0, 0, size, size);
  const raw = photoHeight(ctx.getImageData(0, 0, size, size).data, size);
  return mapsFromHeight(raw, size, PHOTO_MAPS);
}
