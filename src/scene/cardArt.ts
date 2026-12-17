// Playing card art. Faces: CC0 SVG files in src/assets/cards (source and
// licence in LICENSE.md there), one asset per card, fetched on demand and
// drawn once onto a canvas. Back: drawn in code with canvas paths in a
// 100 x 140 unit space (the card is 1 : 1.4). No three.js here: the dev
// preview page (dev/cards-preview.html) uses these functions too.
import { cardCode, type Card } from '../core/deck';

/** Canvas size of one card texture: sharp at about 40 % of a phone screen width. */
export const TEXTURE_W = 640;
export const TEXTURE_H = 896;
/**
 * Corner radius as a fraction of the card width (art and 3D geometry): the
 * outer edge of the SVG card outline (radius 12 + half the 1-unit stroke, in a
 * 240-unit-wide viewBox).
 */
export const CORNER_FRACTION = 12.5 / 240;

type Ctx = CanvasRenderingContext2D;

const W = 100;
const H = 140;

const WHITE = '#ffffff';

// --- faces -------------------------------------------------------------------

// eager map of URLs only; `no-inline`: every face stays a separate file (small
// SVGs would otherwise be inlined into the JS bundle as data URLs)
const FACE_URLS = import.meta.glob<string>('/src/assets/cards/*.svg', {
  eager: true,
  query: '?no-inline',
  import: 'default',
});

/** Decoded faces kept alive: the next cards of the deck and the cards in play. */
const MAX_DECODED = 8;
const decoded = new Map<string, Promise<HTMLImageElement | null>>();
const ready = new Map<string, HTMLImageElement>();

async function decode(url: string | undefined): Promise<HTMLImageElement | null> {
  if (!url) return null;
  const img = new Image();
  img.src = url;
  try {
    await img.decode();
    return img;
  } catch {
    return null;
  }
}

/**
 * Start (or reuse) the fetch and decode of the face of `card`. Resolves null
 * if the asset is missing or fails to load. Keeps at most MAX_DECODED images.
 */
export function loadCardFace(card: Card): Promise<HTMLImageElement | null> {
  const code = cardCode(card);
  const known = decoded.get(code);
  if (known) {
    // most recently used goes to the end
    decoded.delete(code);
    decoded.set(code, known);
    return known;
  }
  const load = decode(FACE_URLS[`/src/assets/cards/${code}.svg`]).then((img) => {
    // not evicted meanwhile: usable without waiting
    if (img && decoded.get(code) === load) ready.set(code, img);
    return img;
  });
  decoded.set(code, load);
  for (const old of decoded.keys()) {
    if (decoded.size <= MAX_DECODED) break;
    decoded.delete(old);
    ready.delete(old);
  }
  return load;
}

/** Start loading the faces of `cards` (the next cards to be drawn). */
export function preloadCardFaces(cards: readonly Card[]): void {
  for (const card of cards) void loadCardFace(card);
}

/** The decoded face of `card` if it is ready now, else null. */
export function readyCardFace(card: Card): HTMLImageElement | null {
  return ready.get(cardCode(card)) ?? null;
}

/**
 * Paint a face over the whole canvas: white card ground, then the SVG (also
 * 5 : 7, so it fills the canvas without distortion). `img` null: plain white.
 * A white stroke covers the SVG's own black outline: the 3D slab has its own
 * edge, and no dark line shows at the rounded mesh corners.
 */
export function drawCardFace(ctx: Ctx, img: HTMLImageElement | null): void {
  const { width, height } = ctx.canvas;
  ctx.fillStyle = WHITE;
  ctx.fillRect(0, 0, width, height);
  if (!img) return;
  ctx.drawImage(img, 0, 0, width, height);
  // SVG units: 240 x 336; outline rect at 0.5 inset, radius 12, stroke 1
  const s = width / 240;
  ctx.save();
  ctx.scale(s, height / 336);
  ctx.beginPath();
  roundRectPath(ctx, 0.5, 0.5, 239, 335, 12);
  ctx.strokeStyle = WHITE;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();
}

// --- helpers -----------------------------------------------------------------

function roundRectPath(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function fillPath(ctx: Ctx, path: () => void, color: string): void {
  ctx.beginPath();
  path();
  ctx.fillStyle = color;
  ctx.fill();
}

const poly = (ctx: Ctx, points: readonly (readonly [number, number])[]) => (): void => {
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
};

// --- back --------------------------------------------------------------------

const MOSAIC = [
  '#1d5f8f', '#22709f', '#2a86b5', '#3a9fc0', '#57b8d6', '#2f7fc4',
  '#2bb0a8', '#239b94', '#26a37f', '#3fb68f', '#2e8f6a', '#4cc2b0',
] as const;

/** Seeded hash of a grid position: the same shade on every draw. */
function shade(i: number, j: number): string {
  let h = Math.imul(i * 73856093 ^ j * 19349663, 0x9e3779b1) ^ 0x5bd1e995;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h ^= h >>> 13;
  return MOSAIC[(h >>> 0) % MOSAIC.length]!;
}

/**
 * Paint the card back: a white margin and a rounded panel of squares, each cut
 * by a "/" diagonal into two triangles in blue, teal and green. The grid is
 * centred on the card and a triangle's shade depends only on its position
 * relative to the centre up to sign, so a 180° turn maps the back onto itself.
 */
export function drawCardBack(ctx: Ctx): void {
  ctx.save();
  ctx.scale(ctx.canvas.width / W, ctx.canvas.height / H);
  ctx.fillStyle = WHITE;
  ctx.fillRect(0, 0, W, H);
  const m = 5;
  ctx.beginPath();
  roundRectPath(ctx, m, m, W - 2 * m, H - 2 * m, 3);
  ctx.clip();
  const s = 7.5;
  const n = 11;
  ctx.lineJoin = 'round';
  for (let i = -n; i < n; i++) {
    for (let j = -n; j < n; j++) {
      const x = 50 + i * s;
      const y = 70 + j * s;
      // triangle A (upper left) of cell (i, j) turns into triangle B (lower
      // right) of cell (−i−1, −j−1): give both the same key
      const keyA = shade(i, j);
      const keyB = shade(-i - 1, -j - 1);
      for (const [tri, color] of [
        [[[x, y], [x + s, y], [x, y + s]], keyA],
        [[[x + s, y], [x + s, y + s], [x, y + s]], keyB],
      ] as const) {
        fillPath(ctx, poly(ctx, tri), color);
        ctx.strokeStyle = WHITE;
        ctx.lineWidth = 0.55;
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}
