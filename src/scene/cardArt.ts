// Playing card art in a flat vector style, drawn with canvas paths only (no
// images, no font glyphs for suits). Every shape is two-tone: split by a
// vertical line into a lighter and a darker half (a folded-paper look).
// Every function draws in a 100 x 140 unit space (the card is 1 : 1.4);
// drawCardFace and drawCardBack scale it to the canvas size. No three.js here:
// the dev preview page (dev/cards-preview.html) calls these functions too.
import '@fontsource/unifrakturcook/latin-700.css';
import { isJoker, type Card, type PlayingCard, type Rank, type Suit } from '../core/deck';

/** Canvas size of one card texture: sharp at about 40 % of a phone screen width. */
export const TEXTURE_W = 640;
export const TEXTURE_H = 896;
/** Corner radius as a fraction of the card width (art and 3D geometry). */
export const CORNER_FRACTION = 0.045;

type Ctx = CanvasRenderingContext2D;
/** Light and dark half of one colour. */
type Tone = readonly [string, string];

const W = 100;
const H = 140;

const WHITE = '#ffffff';
const RED: Tone = ['#df5b41', '#c8472f'];
const BLACK: Tone = ['#3a3a3a', '#262626'];
const GOLD: Tone = ['#f6bb42', '#e39d22'];
const SKIN: Tone = ['#f6cba5', '#eab48a'];
const ERMINE: Tone = ['#f4f4f4', '#dddddd'];
const STEEL: Tone = ['#c9c9c9', '#acacac'];
const GREY_HAIR: Tone = ['#bdbdbd', '#9d9d9d'];
const INK = '#2a2a2a';
// blackletter ranks (bundled web font); the serif stack is the fallback if it fails to load
const RANK_FAMILY = 'UnifrakturCook';
const RANK_FONT = `700 15px '${RANK_FAMILY}', 'Palatino Linotype', Palatino, 'Noto Serif', Georgia, serif`;

let fontLoad: Promise<boolean> | null = null;

/**
 * Load the index font once. Canvas text does not wait for a web font, so call
 * this before drawing faces. Resolves false if loading fails.
 */
export function loadCardFont(): Promise<boolean> {
  fontLoad ??= document.fonts.load(`700 40px '${RANK_FAMILY}'`).then(
    (faces) => faces.length > 0,
    () => false,
  );
  return fontLoad;
}

/** True when a face drawn now gets the index font. */
export function cardFontLoaded(): boolean {
  return document.fonts.check(`700 40px '${RANK_FAMILY}'`);
}

export function suitTone(suit: Suit): Tone {
  return suit === 'H' || suit === 'D' ? RED : BLACK;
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

/** Fill `path` light left of `splitX` and dark right of it. */
function twoTone(ctx: Ctx, path: () => void, tone: Tone, splitX = W / 2): void {
  ctx.beginPath();
  path();
  ctx.fillStyle = tone[0];
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.rect(splitX, -1000, 2000, 2000);
  ctx.clip();
  ctx.beginPath();
  path();
  ctx.fillStyle = tone[1];
  ctx.fill();
  ctx.restore();
}

/** Draw, then draw again turned 180° about the card centre. */
function mirrored(ctx: Ctx, draw: () => void): void {
  draw();
  ctx.save();
  ctx.translate(W, H);
  ctx.rotate(Math.PI);
  draw();
  ctx.restore();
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

const ellipse = (ctx: Ctx, x: number, y: number, rx: number, ry: number) => (): void => {
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
};

// --- suits -------------------------------------------------------------------

/**
 * Add the suit outline to the current path: 1 unit tall, centred on (0, 0).
 * All sub-paths turn the same way, so the default non-zero fill joins them.
 */
function suitPath(ctx: Ctx, suit: Suit): void {
  switch (suit) {
    case 'H':
      ctx.moveTo(0, 0.48);
      ctx.bezierCurveTo(-0.12, 0.34, -0.5, 0.12, -0.5, -0.17);
      ctx.bezierCurveTo(-0.5, -0.37, -0.37, -0.48, -0.25, -0.48);
      ctx.bezierCurveTo(-0.12, -0.48, -0.03, -0.4, 0, -0.29);
      ctx.bezierCurveTo(0.03, -0.4, 0.12, -0.48, 0.25, -0.48);
      ctx.bezierCurveTo(0.37, -0.48, 0.5, -0.37, 0.5, -0.17);
      ctx.bezierCurveTo(0.5, 0.12, 0.12, 0.34, 0, 0.48);
      ctx.closePath();
      break;
    case 'D':
      ctx.moveTo(0, -0.5);
      ctx.lineTo(0.37, 0);
      ctx.lineTo(0, 0.5);
      ctx.lineTo(-0.37, 0);
      ctx.closePath();
      break;
    case 'S':
      ctx.moveTo(0, -0.5);
      ctx.bezierCurveTo(0.12, -0.36, 0.5, -0.17, 0.5, 0.06);
      ctx.bezierCurveTo(0.5, 0.22, 0.38, 0.3, 0.25, 0.3);
      ctx.bezierCurveTo(0.13, 0.3, 0.04, 0.24, 0, 0.16);
      ctx.bezierCurveTo(-0.04, 0.24, -0.13, 0.3, -0.25, 0.3);
      ctx.bezierCurveTo(-0.38, 0.3, -0.5, 0.22, -0.5, 0.06);
      ctx.bezierCurveTo(-0.5, -0.17, -0.12, -0.36, 0, -0.5);
      ctx.closePath();
      // small triangular foot, clockwise on screen like the body
      ctx.moveTo(0, 0.08);
      ctx.lineTo(0.17, 0.5);
      ctx.lineTo(-0.17, 0.5);
      ctx.closePath();
      break;
    case 'C':
      for (const [x, y] of [
        [0, -0.255],
        [-0.245, 0.07],
        [0.245, 0.07],
      ] as const) {
        ctx.moveTo(x + 0.235, y);
        ctx.arc(x, y, 0.235, 0, Math.PI * 2);
      }
      ctx.moveTo(0.14, 0);
      ctx.arc(0, 0, 0.14, 0, Math.PI * 2);
      ctx.moveTo(0, 0.08);
      ctx.lineTo(0.17, 0.5);
      ctx.lineTo(-0.17, 0.5);
      ctx.closePath();
      break;
  }
}

/** Two-tone suit of height `size` centred on (x, y), turned by `angle`. */
export function drawSuit(
  ctx: Ctx,
  suit: Suit,
  x: number,
  y: number,
  size: number,
  angle = 0,
  tone: Tone = suitTone(suit),
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(size, size);
  twoTone(ctx, () => suitPath(ctx, suit), tone, 0);
  ctx.restore();
}

// --- number cards and aces ----------------------------------------------------

/** Rank over a tiny suit, centred on x = `x`. */
function drawIndex(ctx: Ctx, card: PlayingCard, x: number, y: number): void {
  ctx.save();
  ctx.fillStyle = suitTone(card.suit)[1];
  ctx.font = RANK_FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  // every rank (also "10") gets the width of one letter
  const width = ctx.measureText(card.rank).width;
  ctx.translate(x, y);
  ctx.scale(Math.min(1, 11 / width), 1);
  ctx.fillText(card.rank, 0, 0);
  ctx.restore();
  drawSuit(ctx, card.suit, x - 0.6, y + 5.2, 5.6);
}

const L = 27;
const C = 50;
const Rt = 73;
const ROW3 = [21, 70, 119] as const;
const ROW4 = [21, 53.67, 86.33, 119] as const;
// two columns close to the edges; centre pips between the rows
const PIPS: Record<number, readonly (readonly [number, number])[]> = {
  2: [[C, ROW3[0]], [C, ROW3[2]]],
  3: [[C, ROW3[0]], [C, ROW3[1]], [C, ROW3[2]]],
  4: [[L, ROW3[0]], [Rt, ROW3[0]], [L, ROW3[2]], [Rt, ROW3[2]]],
  5: [[L, ROW3[0]], [Rt, ROW3[0]], [C, ROW3[1]], [L, ROW3[2]], [Rt, ROW3[2]]],
  6: ROW3.flatMap((y) => [[L, y], [Rt, y]] as const),
  7: [...ROW3.flatMap((y) => [[L, y], [Rt, y]] as const), [C, 45.5]],
  8: ROW4.flatMap((y) => [[L, y], [Rt, y]] as const),
  9: [...ROW4.flatMap((y) => [[L, y], [Rt, y]] as const), [C, 70]],
  10: [...ROW4.flatMap((y) => [[L, y], [Rt, y]] as const), [C, 37.3], [C, 102.7]],
};

function drawPips(ctx: Ctx, suit: Suit, count: number): void {
  for (const [x, y] of PIPS[count] ?? []) {
    // pips below the centre line are upside down
    drawSuit(ctx, suit, x, y, 21, y > 70 ? Math.PI : 0);
  }
}

// --- court cards ---------------------------------------------------------------
// A flat half-figure in the top half, repeated turned 180° in the bottom half;
// a white diagonal band covers the line where the halves meet.

/** The meeting line rises to the right through the centre: y = 70 − SLOPE (x − 50). */
const SLOPE = 0.25;

/** Small eyes and brows, centred on x = 50. */
function eyes(ctx: Ctx, y: number, brow: string): void {
  for (const dx of [-2.6, 2.6]) {
    fillPath(ctx, ellipse(ctx, 50 + dx, y, 0.75, 0.85), INK);
    ctx.beginPath();
    ctx.moveTo(50 + dx - 1.5, y - 2.1);
    ctx.lineTo(50 + dx + 1.5, y - 2.1);
    ctx.strokeStyle = brow;
    ctx.lineWidth = 0.8;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
}

/** Ermine: tiny dark ticks over the current clip. */
function ermineTicks(ctx: Ctx, x0: number, y0: number, x1: number, y1: number): void {
  ctx.beginPath();
  let row = 0;
  for (let y = y0; y < y1; y += 4.2, row++) {
    for (let x = x0 + (row % 2) * 2.2; x < x1; x += 4.4) {
      ctx.moveTo(x, y);
      ctx.lineTo(x + 0.25, y + 1.5);
    }
  }
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.45;
  ctx.lineCap = 'round';
  ctx.stroke();
}

/** Draw a head designed around (50, 22) larger, centred on (50, 29). */
function head(ctx: Ctx, draw: () => void): void {
  ctx.save();
  ctx.translate(50, 29);
  ctx.scale(1.55, 1.55);
  ctx.translate(-50, -22);
  draw();
  ctx.restore();
}

function drawKing(ctx: Ctx, suit: Suit): void {
  const tone = suitTone(suit);
  // body: designed for a smaller head, moved down under the large one
  ctx.save();
  ctx.translate(0, 6);
  // wide hexagonal ermine robe
  const robe = poly(ctx, [[34, 38], [66, 38], [84, 50], [84, 95], [16, 95], [16, 50]]);
  twoTone(ctx, robe, ERMINE);
  ctx.save();
  ctx.beginPath();
  robe();
  ctx.clip();
  ermineTicks(ctx, 17, 41, 84, 95);
  ctx.restore();
  // diamond panel in the suit colour with a small gold suit
  twoTone(ctx, poly(ctx, [[50, 40], [62, 54], [50, 68], [38, 54]]), tone);
  drawSuit(ctx, suit, 50, 55, 8, 0, GOLD);
  // hair, face, beard
  ctx.restore();
  head(ctx, () => {
  twoTone(ctx, () => roundRectPath(ctx, 41.5, 13, 17, 17, 5), GREY_HAIR);
  twoTone(ctx, ellipse(ctx, 50, 22, 6, 7.2), SKIN);
  eyes(ctx, 20.8, '#7d7d7d');
  twoTone(ctx, poly(ctx, [[43.6, 22.5], [46, 25.5], [54, 25.5], [56.4, 22.5], [57.2, 29.5], [50, 37], [42.8, 29.5]]), GREY_HAIR);
  fillPath(ctx, poly(ctx, [[46, 25.4], [50, 24.2], [54, 25.4], [52.5, 26.6], [47.5, 26.6]]), '#8a8a8a');
  fillPath(ctx, ellipse(ctx, 50, 28, 1.6, 0.6), '#b8574a');
  // gold crown
  twoTone(ctx, poly(ctx, [[42.5, 16], [42.5, 10.5], [46.2, 12.8], [50, 9.5], [53.8, 12.8], [57.5, 10.5], [57.5, 16]]), GOLD);
  fillPath(ctx, ellipse(ctx, 50, 14, 0.9, 0.9), tone[0]);
  });
}

function drawQueen(ctx: Ctx, suit: Suit): void {
  const tone = suitTone(suit);
  // body: designed for a smaller head, moved down under the large one
  ctx.save();
  ctx.translate(0, 6);
  // dress in the suit colour with a white diagonal sash
  const dress = (): void => {
    poly(ctx, [[38, 42], [62, 42], [72, 95], [28, 95]])();
    // sleeves
    poly(ctx, [[39, 42], [27, 46], [21, 72], [29, 74], [37, 54]])();
    poly(ctx, [[61, 42], [73, 46], [79, 72], [71, 74], [63, 54]])();
  };
  twoTone(ctx, dress, tone);
  ctx.save();
  ctx.beginPath();
  dress();
  ctx.clip();
  // sash from the right shoulder down to the left hip
  fillPath(ctx, poly(ctx, [[58, 42], [64, 44], [36, 80], [30, 78]]), WHITE);
  ctx.restore();
  // standing ermine collar
  const collar = poly(ctx, [[27, 33], [41, 40], [59, 40], [73, 33], [75, 49], [58, 46], [42, 46], [25, 49]]);
  twoTone(ctx, collar, ERMINE);
  ctx.save();
  ctx.beginPath();
  collar();
  ctx.clip();
  ermineTicks(ctx, 25, 34, 75, 49);
  ctx.restore();
  fillPath(ctx, ellipse(ctx, 50, 44, 1.3, 1.3), GOLD[0]);
  // hairdo shaped like the suit, then neck and face
  ctx.restore();
  head(ctx, () => {
  drawSuit(ctx, suit, 50, 21.6, 25, 0, tone);
  twoTone(ctx, () => ctx.rect(48, 26, 4, 9), SKIN);
  twoTone(ctx, ellipse(ctx, 50, 22.5, 5.4, 6.6), SKIN);
  eyes(ctx, 21.6, INK);
  fillPath(ctx, ellipse(ctx, 50, 26.4, 1.4, 0.65), tone[1]);
  // small gold crown
  twoTone(ctx, poly(ctx, [[45.5, 14.5], [45.5, 10.8], [47.8, 12.4], [50, 10], [52.2, 12.4], [54.5, 10.8], [54.5, 14.5]]), GOLD);
  });
}

function drawJack(ctx: Ctx, suit: Suit): void {
  const tone = suitTone(suit);
  // body: designed for a smaller head, moved down under the large one
  ctx.save();
  ctx.translate(0, 6);
  const hair: Tone = suit === 'H' || suit === 'D' ? ['#b0502f', '#93401f'] : ['#2f2f2f', '#1c1c1c'];
  // grey tunic with armour plates
  // rounded shoulders
  const tunic = (): void => {
    ctx.moveTo(40, 40);
    ctx.quadraticCurveTo(22, 40, 18, 54);
    ctx.lineTo(18, 95);
    ctx.lineTo(82, 95);
    ctx.lineTo(82, 54);
    ctx.quadraticCurveTo(78, 40, 60, 40);
    ctx.closePath();
  };
  twoTone(ctx, tunic, STEEL);
  ctx.save();
  ctx.beginPath();
  tunic();
  ctx.clip();
  ctx.beginPath();
  for (let y = 50; y < 95; y += 6) {
    ctx.moveTo(18, y);
    ctx.lineTo(82, y);
  }
  ctx.moveTo(31, 43);
  ctx.lineTo(27, 95);
  ctx.moveTo(69, 43);
  ctx.lineTo(73, 95);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.lineWidth = 0.6;
  ctx.stroke();
  // wide diagonal sash in the suit colour with gold emblems
  twoTone(ctx, poly(ctx, [[27, 41], [40, 41], [84, 78], [84, 90]]), tone);
  ctx.restore();
  drawSuit(ctx, suit, 46, 52, 6, 0, GOLD);
  drawSuit(ctx, suit, 25.5, 49, 5.5, 0, GOLD);
  drawSuit(ctx, suit, 74.5, 49, 5.5, 0, GOLD);
  // neck, face, short hair, pointed beard
  ctx.restore();
  head(ctx, () => {
  twoTone(ctx, () => ctx.rect(47.6, 26, 4.8, 8), SKIN);
  twoTone(ctx, ellipse(ctx, 50, 22, 5.6, 7), SKIN);
  twoTone(ctx, () => {
    ctx.moveTo(44.2, 23);
    ctx.bezierCurveTo(43, 13, 57, 13, 55.8, 23);
    ctx.lineTo(55, 19);
    ctx.bezierCurveTo(53, 17.5, 47, 17.5, 45, 19);
    ctx.closePath();
  }, hair);
  eyes(ctx, 21.4, hair[1]);
  twoTone(ctx, poly(ctx, [[46.6, 26.2], [53.4, 26.2], [50, 32]]), hair);
  fillPath(ctx, poly(ctx, [[46.4, 25.6], [50, 24.4], [53.6, 25.6], [50, 26.3]]), hair[1]);
  });
}

const FIGURES: Record<'J' | 'Q' | 'K', (ctx: Ctx, suit: Suit) => void> = {
  K: drawKing,
  Q: drawQueen,
  J: drawJack,
};

function drawCourt(ctx: Ctx, rank: 'J' | 'Q' | 'K', suit: Suit): void {
  const tone = suitTone(suit);
  // the figure, clipped to the inner frame and to its side of the meeting line
  mirrored(ctx, () => {
    ctx.save();
    ctx.beginPath();
    roundRectPath(ctx, 7.5, 7.5, 85, 125, 2.5);
    ctx.clip();
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(W, 0);
    ctx.lineTo(W, 70 - SLOPE * 50);
    ctx.lineTo(0, 70 + SLOPE * 50);
    ctx.closePath();
    ctx.clip();
    FIGURES[rank](ctx, suit);
    ctx.restore();
  });
  // white diagonal band where the halves meet
  const band = 2.8;
  fillPath(ctx, poly(ctx, [
    [7.5, 70 + SLOPE * 42.5 - band],
    [92.5, 70 - SLOPE * 42.5 - band],
    [92.5, 70 - SLOPE * 42.5 + band],
    [7.5, 70 + SLOPE * 42.5 + band],
  ]), WHITE);
  // double frame: a wide outer line in the suit colour, a white gap, a thin inner line
  ctx.beginPath();
  roundRectPath(ctx, 3.6, 3.6, W - 7.2, H - 7.2, 3);
  ctx.strokeStyle = tone[1];
  ctx.lineWidth = 2.2;
  ctx.stroke();
  ctx.beginPath();
  roundRectPath(ctx, 7.5, 7.5, 85, 125, 2.5);
  ctx.lineWidth = 0.9;
  ctx.stroke();
}

const isCourt = (rank: Rank): rank is 'J' | 'Q' | 'K' => rank === 'J' || rank === 'Q' || rank === 'K';

/** Paint the face of `card` over the whole canvas (canvas aspect 1 : 1.4). */
export function drawCardFace(ctx: Ctx, card: Card): void {
  ctx.save();
  ctx.scale(ctx.canvas.width / W, ctx.canvas.height / H);
  ctx.fillStyle = WHITE;
  ctx.fillRect(0, 0, W, H);
  if (isJoker(card)) {
    // placeholder: JOKER1.svg / JOKER2.svg replace it
    ctx.fillStyle = INK;
    ctx.font = RANK_FONT;
    ctx.textAlign = 'center';
    ctx.fillText('JOKER', W / 2, H / 2);
    ctx.restore();
    return;
  }
  if (card.rank === 'A') drawSuit(ctx, card.suit, 50, 70, 40);
  else if (isCourt(card.rank)) drawCourt(ctx, card.rank, card.suit);
  else drawPips(ctx, card.suit, Number(card.rank));
  // court cards: index inside the frame
  const court = isCourt(card.rank);
  mirrored(ctx, () => drawIndex(ctx, card, court ? 15.5 : 9.5, court ? 21 : 16));
  ctx.restore();
}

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
