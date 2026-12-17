// Playing card art, drawn with canvas paths only (no images, no font glyphs for
// suits). Every function draws in a 100 x 140 unit space (the card is 1 : 1.4);
// drawCardFace and drawCardBack scale it to the canvas size. No three.js here:
// the dev preview page (dev/cards-preview.html) calls these functions too.
import type { Card, Rank, Suit } from '../core/deck';

/** Canvas size of one card texture: sharp at about 40 % of a phone screen width. */
export const TEXTURE_W = 640;
export const TEXTURE_H = 896;
/** Corner radius as a fraction of the card width (art and 3D geometry). */
export const CORNER_FRACTION = 0.045;

type Ctx = CanvasRenderingContext2D;

const W = 100;
const H = 140;
const R = CORNER_FRACTION * W;

const PAPER = '#f8f3e6';
const RED = '#a8162a';
const BLACK = '#1d1d22';
const GOLD = '#c89b33';
const GOLD_LIGHT = '#ecd07e';
const GOLD_DARK = '#7a5813';
const BLUE = '#27457f';
const BORDER = '#c4b89b';
const BACK = '#6e1a28';
const BACK_LINE = 'rgba(246, 222, 190, 0.5)';
const CREAM = '#f3e2c4';
// lining figures (Georgia has old-style figures that drop below the line);
// Android maps the generic serif to Noto Serif
const SERIF = `'Times New Roman', Times, 'Noto Serif', serif`;

export function suitColor(suit: Suit): string {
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

/** Draw, then draw again turned 180° about the card centre. */
function mirrored(ctx: Ctx, draw: () => void): void {
  draw();
  ctx.save();
  ctx.translate(W, H);
  ctx.rotate(Math.PI);
  draw();
  ctx.restore();
}

/** Draw, then draw again mirrored left-right about the card's vertical centre line. */
function mirroredX(ctx: Ctx, draw: () => void): void {
  draw();
  ctx.save();
  ctx.translate(W, 0);
  ctx.scale(-1, 1);
  draw();
  ctx.restore();
}

/** Scroll (C-curl) of length `size` from (x, y), turned by `angle`, ending in a dot. */
function curl(ctx: Ctx, x: number, y: number, size: number, angle: number, color: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(size, size);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(0.35, -0.12, 0.85, 0.05, 0.8, 0.45);
  ctx.bezierCurveTo(0.76, 0.75, 0.42, 0.78, 0.4, 0.55);
  ctx.strokeStyle = color;
  ctx.lineWidth = 0.09;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0.47, 0.52, 0.09, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

/** Pointed leaf of length `size` from (x, y) along `angle`. */
function leaf(ctx: Ctx, x: number, y: number, size: number, angle: number, color: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(size, size);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(0.5, -0.32, 1, 0);
  ctx.quadraticCurveTo(0.5, 0.32, 0, 0);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function dot(ctx: Ctx, x: number, y: number, r: number, color: string): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

/** Very fine paper grain over the whole canvas (fixed seed: same grain on every card). */
function addGrain(ctx: Ctx, amount: number): void {
  const { width, height } = ctx.canvas;
  const image = ctx.getImageData(0, 0, width, height);
  const d = image.data;
  let seed = 0x2f6b1d;
  for (let i = 0; i < d.length; i += 4) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const n = ((seed >>> 24) / 255 - 0.5) * amount;
    d[i] = d[i]! + n;
    d[i + 1] = d[i + 1]! + n;
    d[i + 2] = d[i + 2]! + n * 1.2;
  }
  ctx.putImageData(image, 0, 0);
}

// --- suits -------------------------------------------------------------------

/**
 * Add the suit outline to the current path: about 1 unit tall, centred on (0, 0).
 * All sub-paths turn the same way, so the default non-zero fill joins them.
 */
function suitPath(ctx: Ctx, suit: Suit): void {
  switch (suit) {
    case 'H':
      ctx.moveTo(0, 0.46);
      ctx.bezierCurveTo(-0.06, 0.32, -0.5, 0.1, -0.5, -0.18);
      ctx.bezierCurveTo(-0.5, -0.36, -0.38, -0.47, -0.25, -0.47);
      ctx.bezierCurveTo(-0.12, -0.47, -0.02, -0.38, 0, -0.27);
      ctx.bezierCurveTo(0.02, -0.38, 0.12, -0.47, 0.25, -0.47);
      ctx.bezierCurveTo(0.38, -0.47, 0.5, -0.36, 0.5, -0.18);
      ctx.bezierCurveTo(0.5, 0.1, 0.06, 0.32, 0, 0.46);
      ctx.closePath();
      break;
    case 'D':
      ctx.moveTo(0, -0.5);
      ctx.quadraticCurveTo(0.16, -0.21, 0.38, 0);
      ctx.quadraticCurveTo(0.16, 0.21, 0, 0.5);
      ctx.quadraticCurveTo(-0.16, 0.21, -0.38, 0);
      ctx.quadraticCurveTo(-0.16, -0.21, 0, -0.5);
      ctx.closePath();
      break;
    case 'S':
      ctx.moveTo(0, -0.5);
      ctx.bezierCurveTo(0.06, -0.36, 0.48, -0.16, 0.48, 0.09);
      ctx.bezierCurveTo(0.48, 0.25, 0.37, 0.32, 0.26, 0.32);
      ctx.bezierCurveTo(0.16, 0.32, 0.08, 0.27, 0.04, 0.2);
      // flared stem
      ctx.bezierCurveTo(0.05, 0.35, 0.12, 0.45, 0.22, 0.5);
      ctx.quadraticCurveTo(0, 0.47, -0.22, 0.5);
      ctx.bezierCurveTo(-0.12, 0.45, -0.05, 0.35, -0.04, 0.2);
      ctx.bezierCurveTo(-0.08, 0.27, -0.16, 0.32, -0.26, 0.32);
      ctx.bezierCurveTo(-0.37, 0.32, -0.48, 0.25, -0.48, 0.09);
      ctx.bezierCurveTo(-0.48, -0.16, -0.06, -0.36, 0, -0.5);
      ctx.closePath();
      break;
    case 'C':
      for (const [x, y] of [
        [0, -0.26],
        [-0.25, 0.08],
        [0.25, 0.08],
      ] as const) {
        ctx.moveTo(x + 0.235, y);
        ctx.arc(x, y, 0.235, 0, Math.PI * 2);
      }
      ctx.moveTo(0.13, 0.02);
      ctx.arc(0, 0.02, 0.13, 0, Math.PI * 2);
      // flared stem, clockwise on screen like the arcs
      ctx.moveTo(-0.04, 0.12);
      ctx.lineTo(0.04, 0.12);
      ctx.bezierCurveTo(0.05, 0.33, 0.12, 0.45, 0.22, 0.5);
      ctx.quadraticCurveTo(0, 0.47, -0.22, 0.5);
      ctx.bezierCurveTo(-0.12, 0.45, -0.05, 0.33, -0.04, 0.12);
      ctx.closePath();
      break;
  }
}

/** Fill a suit of height `size` centred on (x, y), turned by `angle`. */
export function drawSuit(
  ctx: Ctx,
  suit: Suit,
  x: number,
  y: number,
  size: number,
  angle = 0,
  color = suitColor(suit),
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(size, size);
  ctx.beginPath();
  suitPath(ctx, suit);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

/** Large suit with a fine paper inline, like an engraved ace. */
function ornateSuit(ctx: Ctx, suit: Suit, x: number, y: number, size: number): void {
  drawSuit(ctx, suit, x, y, size);
  drawSuit(ctx, suit, x, y, size * 0.87, 0, PAPER);
  drawSuit(ctx, suit, x, y, size * 0.81);
  drawSuit(ctx, suit, x, y, size * 0.2, 0, PAPER);
}

// --- face --------------------------------------------------------------------

/** Rank over a small suit in the top-left corner. */
function drawIndex(ctx: Ctx, card: Card): void {
  ctx.save();
  ctx.fillStyle = suitColor(card.suit);
  ctx.font = `700 14px ${SERIF}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  // every rank (also "10") gets the width of one letter
  const width = ctx.measureText(card.rank).width;
  ctx.translate(8.8, 16.2);
  ctx.scale(Math.min(1, 9.6 / width), 1);
  ctx.fillText(card.rank, 0, 0);
  ctx.restore();
  drawSuit(ctx, card.suit, 8.8, 23.2, 7.4);
}

const L = 30;
const C = 50;
const Rt = 70;
// classic pip positions (Anglo-American pattern): columns 30/50/70, rows at
// the quarter points of 26..114, centre pips between rows
const PIPS: Record<number, readonly (readonly [number, number])[]> = {
  2: [[C, 26], [C, 114]],
  3: [[C, 26], [C, 70], [C, 114]],
  4: [[L, 26], [Rt, 26], [L, 114], [Rt, 114]],
  5: [[L, 26], [Rt, 26], [C, 70], [L, 114], [Rt, 114]],
  6: [[L, 26], [Rt, 26], [L, 70], [Rt, 70], [L, 114], [Rt, 114]],
  7: [[L, 26], [Rt, 26], [C, 48], [L, 70], [Rt, 70], [L, 114], [Rt, 114]],
  8: [[L, 26], [Rt, 26], [C, 48], [L, 70], [Rt, 70], [C, 92], [L, 114], [Rt, 114]],
  9: [
    [L, 26], [Rt, 26], [L, 55.3], [Rt, 55.3], [C, 70],
    [L, 84.7], [Rt, 84.7], [L, 114], [Rt, 114],
  ],
  10: [
    [L, 26], [Rt, 26], [C, 40.7], [L, 55.3], [Rt, 55.3],
    [L, 84.7], [Rt, 84.7], [C, 99.3], [L, 114], [Rt, 114],
  ],
};

function drawPips(ctx: Ctx, suit: Suit, count: number): void {
  for (const [x, y] of PIPS[count] ?? []) {
    // pips below the centre line are upside down
    drawSuit(ctx, suit, x, y, 16, y > 70 ? Math.PI : 0);
  }
}

/** Ornamental oval frame around the ace of spades. */
function drawSpadeFrame(ctx: Ctx): void {
  const ring = (rx: number, ry: number, width: number, color: string): void => {
    ctx.beginPath();
    ctx.ellipse(50, 70, rx, ry, 0, 0, Math.PI * 2);
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.stroke();
  };
  ring(33, 43, 0.9, BLACK);
  ring(30.4, 40.4, 0.3, BLACK);
  ctx.save();
  ctx.setLineDash([0.001, 1.7]);
  ctx.lineCap = 'round';
  ring(35.4, 45.4, 0.75, GOLD_DARK);
  ctx.restore();
  // leaves on the ring, along its tangent
  for (let k = 0; k < 16; k++) {
    const a = ((k + 0.5) / 16) * Math.PI * 2;
    if (Math.abs(Math.cos(a)) < 0.25) continue; // keep the top and bottom clear for the crest
    const x = 50 + 33 * Math.cos(a);
    const y = 70 + 43 * Math.sin(a);
    const tangent = Math.atan2(43 * Math.cos(a), -33 * Math.sin(a));
    leaf(ctx, x, y, 4.2, tangent - 0.35, GOLD);
    leaf(ctx, x, y, 4.2, tangent + Math.PI + 0.35, GOLD);
    dot(ctx, x, y, 0.7, BLACK);
  }
  // crest above (and, turned, below) the oval
  mirrored(ctx, () => {
    mirroredX(ctx, () => {
      curl(ctx, 48.6, 25.6, 9, Math.PI + 0.35, BLACK);
      leaf(ctx, 47, 28.6, 5, Math.PI - 0.5, GOLD);
    });
    ctx.save();
    ctx.translate(50, 22.5);
    ctx.beginPath();
    ctx.moveTo(0, -3.2);
    ctx.lineTo(2, 0);
    ctx.lineTo(0, 3.2);
    ctx.lineTo(-2, 0);
    ctx.closePath();
    ctx.fillStyle = BLACK;
    ctx.fill();
    ctx.restore();
    dot(ctx, 50, 17.6, 0.9, GOLD_DARK);
  });
  // side studs
  mirroredX(ctx, () => {
    dot(ctx, 12.2, 70, 1.1, BLACK);
    dot(ctx, 12.2, 66.6, 0.6, GOLD_DARK);
    dot(ctx, 12.2, 73.4, 0.6, GOLD_DARK);
  });
}

function drawAce(ctx: Ctx, suit: Suit): void {
  if (suit === 'S') {
    drawSpadeFrame(ctx);
    ornateSuit(ctx, suit, 50, 70, 46);
  } else {
    ornateSuit(ctx, suit, 50, 70, 38);
  }
}

// --- court cards ---------------------------------------------------------------
// No figures: each court card has an emblem in the top half of a double frame,
// repeated upside down in the bottom half like a real court card.

const FRAME = { x: 16, y: 11.5, w: 68, h: 117 } as const;

function goldFill(ctx: Ctx, y0: number, y1: number): CanvasGradient {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, GOLD_LIGHT);
  g.addColorStop(1, GOLD);
  return g;
}

/** Fill and outline the current path in gold. */
function gold(ctx: Ctx, y0: number, y1: number, line = 0.45): void {
  ctx.fillStyle = goldFill(ctx, y0, y1);
  ctx.fill();
  ctx.strokeStyle = GOLD_DARK;
  ctx.lineWidth = line;
  ctx.lineJoin = 'round';
  ctx.stroke();
}

/** King: royal crown with a velvet cap and jewels, laurel branches, suit below. */
function kingEmblem(ctx: Ctx, suit: Suit, color: string): void {
  // velvet cap behind the crown
  ctx.beginPath();
  ctx.moveTo(36, 45);
  ctx.bezierCurveTo(35, 30, 65, 30, 64, 45);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  // crown points and band
  const tips: readonly (readonly [number, number])[] = [
    [33, 28.5], [41.5, 32], [50, 24.5], [58.5, 32], [67, 28.5],
  ];
  const valleys = [37.5, 46, 54, 62.5];
  ctx.beginPath();
  ctx.moveTo(35, 44);
  ctx.lineTo(tips[0]![0], tips[0]![1]);
  for (let i = 0; i < valleys.length; i++) {
    ctx.quadraticCurveTo(valleys[i]! - 1.5, 37, valleys[i]!, 39);
    ctx.quadraticCurveTo(valleys[i]! + 1.5, 37, tips[i + 1]![0], tips[i + 1]![1]);
  }
  ctx.lineTo(65, 44);
  ctx.closePath();
  gold(ctx, 24, 44);
  // band with jewels
  ctx.beginPath();
  roundRectPath(ctx, 33.5, 43, 33, 6.4, 1.2);
  gold(ctx, 43, 49.4);
  for (const x of [38, 44, 50, 56, 62]) {
    ctx.beginPath();
    ctx.ellipse(x, 46.2, x === 50 ? 1.9 : 1.3, x === 50 ? 2.1 : 1.6, 0, 0, Math.PI * 2);
    ctx.fillStyle = x === 44 || x === 56 ? BLUE : color;
    ctx.fill();
  }
  // pearls on the points, the suit on the centre point
  for (const [x, y] of tips) {
    if (x === 50) continue;
    ctx.beginPath();
    ctx.arc(x, y - 1.3, 1.4, 0, Math.PI * 2);
    gold(ctx, y - 3, y, 0.35);
  }
  drawSuit(ctx, suit, 50, 21, 6, 0, color);
  // jewels in the crown body
  dot(ctx, 50, 34.5, 1.5, BLUE);
  mirroredX(ctx, () => dot(ctx, 41.5, 37, 1, color));
  // suit with laurel branches
  drawSuit(ctx, suit, 50, 59, 13, 0, color);
  mirroredX(ctx, () => {
    ctx.beginPath();
    ctx.arc(50, 50, 25, Math.PI * 0.86, Math.PI * 1.21);
    ctx.strokeStyle = GOLD_DARK;
    ctx.lineWidth = 0.5;
    ctx.stroke();
    for (let k = 0; k < 6; k++) {
      const a = Math.PI * (0.88 + k * 0.064);
      const x = 50 + 25 * Math.cos(a);
      const y = 50 + 25 * Math.sin(a);
      const t = a + Math.PI / 2; // tangent, pointing up the branch
      leaf(ctx, x, y, 4.4, t - 0.6, GOLD);
      leaf(ctx, x, y, 3.8, t + 0.7, GOLD_DARK);
    }
    curl(ctx, 42.5, 60, 7, Math.PI - 0.2, color);
  });
}

/** Queen: heraldic rose with a pearl coronet, leaves, suit below. */
function queenEmblem(ctx: Ctx, suit: Suit, color: string): void {
  const cx = 50;
  const cy = 42;
  // leaves on each side
  mirroredX(ctx, () => {
    ctx.beginPath();
    ctx.moveTo(42, 47);
    ctx.quadraticCurveTo(34, 52, 27, 50);
    ctx.strokeStyle = GOLD_DARK;
    ctx.lineWidth = 0.6;
    ctx.stroke();
    leaf(ctx, 35, 50.6, 9, Math.PI - 0.35, GOLD);
    leaf(ctx, 31, 50.8, 7, Math.PI + 0.55, GOLD_DARK);
    curl(ctx, 41, 61, 7, Math.PI - 0.2, color);
  });
  // sepals between the outer petals
  for (let k = 0; k < 5; k++) {
    const a = -Math.PI / 2 + Math.PI / 5 + (k * 2 * Math.PI) / 5;
    leaf(ctx, cx, cy, 13.5, a, GOLD);
  }
  // outer petals
  for (let k = 0; k < 5; k++) {
    const a = -Math.PI / 2 + (k * 2 * Math.PI) / 5;
    ctx.beginPath();
    ctx.arc(cx + 6.3 * Math.cos(a), cy + 6.3 * Math.sin(a), 5.3, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }
  // inner petals: paper with a suit-coloured edge
  for (let k = 0; k < 5; k++) {
    const a = -Math.PI / 2 + Math.PI / 5 + (k * 2 * Math.PI) / 5;
    ctx.beginPath();
    ctx.arc(cx + 3.4 * Math.cos(a), cy + 3.4 * Math.sin(a), 3.4, 0, Math.PI * 2);
    ctx.fillStyle = PAPER;
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 0.4;
    ctx.stroke();
  }
  // seeded centre
  ctx.beginPath();
  ctx.arc(cx, cy, 2.6, 0, Math.PI * 2);
  gold(ctx, cy - 2.6, cy + 2.6, 0.35);
  for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI) / 3;
    dot(ctx, cx + 1.5 * Math.cos(a), cy + 1.5 * Math.sin(a), 0.35, GOLD_DARK);
  }
  // pearl coronet above the rose
  ctx.beginPath();
  ctx.moveTo(40.5, 26.5);
  for (let k = 0; k <= 4; k++) {
    const x = 40.5 + k * 4.75;
    ctx.lineTo(x, k % 2 === 0 ? 20 : 22);
    if (k < 4) ctx.lineTo(x + 2.375, 24);
  }
  ctx.lineTo(59.5, 26.5);
  ctx.closePath();
  gold(ctx, 19.5, 26.5, 0.4);
  ctx.beginPath();
  roundRectPath(ctx, 39.5, 25.9, 21, 2.8, 0.8);
  gold(ctx, 25.9, 28.7, 0.35);
  for (let k = 0; k <= 4; k++) {
    const x = 40.5 + k * 4.75;
    dot(ctx, x, k % 2 === 0 ? 18.9 : 20.9, 1.1, k === 2 ? color : CREAM);
    ctx.lineWidth = 0.3;
    ctx.strokeStyle = GOLD_DARK;
    ctx.stroke();
  }
  dot(ctx, 50, 27.3, 0.8, BLUE);
  drawSuit(ctx, suit, 50, 62.5, 10, 0, color);
}

/** Jack: crossed halberds behind a shield with the suit. */
function jackEmblem(ctx: Ctx, suit: Suit, color: string): void {
  mirroredX(ctx, () => {
    ctx.save();
    // long enough that the head stands clear above the shield corner
    ctx.translate(30, 66);
    ctx.rotate(0.62);
    const len = 54;
    // shaft
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -len);
    ctx.strokeStyle = BLUE;
    ctx.lineWidth = 1.7;
    ctx.lineCap = 'round';
    ctx.stroke();
    // shaft bindings
    for (const y of [-len + 8, -len * 0.45]) {
      ctx.beginPath();
      ctx.rect(-1.2, y, 2.4, 1.2);
      gold(ctx, y, y + 1.2, 0.25);
    }
    // spike
    ctx.beginPath();
    ctx.moveTo(-0.9, -len);
    ctx.lineTo(0, -len - 6.5);
    ctx.lineTo(0.9, -len);
    ctx.closePath();
    gold(ctx, -len - 6.5, -len, 0.3);
    // crescent axe blade (outward) and back fluke
    ctx.beginPath();
    ctx.moveTo(0.8, -len + 4);
    ctx.quadraticCurveTo(4.5, -len + 5, 7, -len + 6.5);
    ctx.quadraticCurveTo(4.6, -len + 1, 7, -len - 3.5);
    ctx.quadraticCurveTo(4.5, -len - 1.8, 0.8, -len - 1.2);
    ctx.closePath();
    gold(ctx, -len - 3.5, -len + 6.5, 0.35);
    ctx.beginPath();
    ctx.moveTo(-0.8, -len + 0.6);
    ctx.quadraticCurveTo(-3, -len + 1.2, -4.6, -len + 3.6);
    ctx.lineTo(-0.8, -len + 2.6);
    ctx.closePath();
    gold(ctx, -len, -len + 3.6, 0.3);
    // butt cap
    ctx.beginPath();
    ctx.arc(0, 0.6, 1.3, 0, Math.PI * 2);
    gold(ctx, -0.7, 1.9, 0.3);
    ctx.restore();
    curl(ctx, 42, 63.5, 5.5, Math.PI - 0.1, color);
  });
  // heater shield
  const shield = (): void => {
    ctx.beginPath();
    ctx.moveTo(39, 29.5);
    ctx.lineTo(61, 29.5);
    ctx.lineTo(61, 41);
    ctx.quadraticCurveTo(61, 53.5, 50, 60);
    ctx.quadraticCurveTo(39, 53.5, 39, 41);
    ctx.closePath();
  };
  shield();
  ctx.fillStyle = PAPER;
  ctx.fill();
  // blue chief with gold studs
  ctx.save();
  shield();
  ctx.clip();
  ctx.fillStyle = BLUE;
  ctx.fillRect(38, 29, 24, 5.6);
  ctx.restore();
  for (const x of [44, 50, 56]) dot(ctx, x, 32.2, 0.9, GOLD_LIGHT);
  shield();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.strokeStyle = GOLD_DARK;
  ctx.lineWidth = 0.3;
  ctx.stroke();
  drawSuit(ctx, suit, 50, 45.5, 12, 0, color);
  // plume on top of the shield
  ctx.beginPath();
  ctx.moveTo(50, 29.5);
  ctx.bezierCurveTo(48, 25, 51.5, 22, 54, 19.5);
  ctx.bezierCurveTo(53.5, 23, 52.5, 26, 50, 29.5);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(50, 29.5);
  ctx.bezierCurveTo(47, 26, 46, 23, 46, 20.5);
  ctx.bezierCurveTo(48.5, 23, 50, 26, 50, 29.5);
  ctx.fillStyle = GOLD;
  ctx.fill();
}

const EMBLEMS: Record<'J' | 'Q' | 'K', (ctx: Ctx, suit: Suit, color: string) => void> = {
  K: kingEmblem,
  Q: queenEmblem,
  J: jackEmblem,
};

function drawCourt(ctx: Ctx, rank: 'J' | 'Q' | 'K', suit: Suit): void {
  const color = suitColor(suit);
  const { x, y, w, h } = FRAME;
  // pale gold wash inside the frame
  ctx.beginPath();
  roundRectPath(ctx, x + 1.6, y + 1.6, w - 3.2, h - 3.2, 1.4);
  ctx.fillStyle = 'rgba(200, 155, 51, 0.09)';
  ctx.fill();
  mirrored(ctx, () => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x + 1.6, y + 1.6, w - 3.2, H / 2 - y - 1.6);
    ctx.clip();
    EMBLEMS[rank](ctx, suit, color);
    // flourishes in the frame corners
    mirroredX(ctx, () => curl(ctx, x + 3, y + 3.4, 6, 0.5, GOLD_DARK));
    ctx.restore();
  });
  // centre divider with a lozenge
  ctx.beginPath();
  ctx.moveTo(x + 1.6, H / 2);
  ctx.lineTo(x + w - 1.6, H / 2);
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 0.45;
  ctx.stroke();
  drawSuit(ctx, 'D', W / 2, H / 2, 4.4, 0, GOLD);
  mirroredX(ctx, () => dot(ctx, 44.5, H / 2, 0.8, color));
  // double frame: suit colour outside, gold inside
  ctx.beginPath();
  roundRectPath(ctx, x, y, w, h, 2.2);
  ctx.strokeStyle = color;
  ctx.lineWidth = 0.9;
  ctx.stroke();
  ctx.beginPath();
  roundRectPath(ctx, x + 1.6, y + 1.6, w - 3.2, h - 3.2, 1.4);
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 0.5;
  ctx.stroke();
}

const isCourt = (rank: Rank): rank is 'J' | 'Q' | 'K' => rank === 'J' || rank === 'Q' || rank === 'K';

/** Paint the face of `card` over the whole canvas (canvas aspect 1 : 1.4). */
export function drawCardFace(ctx: Ctx, card: Card): void {
  ctx.save();
  ctx.scale(ctx.canvas.width / W, ctx.canvas.height / H);
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, W, H);
  // warm, slightly darker paper toward the edges
  const g = ctx.createRadialGradient(50, 70, 25, 50, 70, 92);
  g.addColorStop(0, 'rgba(255, 255, 250, 0.35)');
  g.addColorStop(1, 'rgba(200, 180, 140, 0.16)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // thin inner border that follows the rounded corners
  ctx.beginPath();
  roundRectPath(ctx, 2.4, 2.4, W - 4.8, H - 4.8, R - 1.6);
  ctx.strokeStyle = BORDER;
  ctx.lineWidth = 0.35;
  ctx.stroke();

  mirrored(ctx, () => drawIndex(ctx, card));
  if (card.rank === 'A') drawAce(ctx, card.suit);
  else if (isCourt(card.rank)) drawCourt(ctx, card.rank, card.suit);
  else drawPips(ctx, card.suit, Number(card.rank));
  ctx.restore();
  addGrain(ctx, 7);
}

// --- back --------------------------------------------------------------------

/** Four-petal rosette centred on (x, y). */
function rosette(ctx: Ctx, x: number, y: number, size: number, color: string): void {
  for (let k = 0; k < 4; k++) leaf(ctx, x, y, size, (k * Math.PI) / 2, color);
  dot(ctx, x, y, size * 0.22, BACK);
}

/** Paint the card back (one design for all cards; symmetric under a 180° turn). */
export function drawCardBack(ctx: Ctx): void {
  ctx.save();
  ctx.scale(ctx.canvas.width / W, ctx.canvas.height / H);
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, W, H);
  // coloured panel inside a white margin that follows the rounded corners
  const m = 4;
  const panel = (inset: number): void => {
    ctx.beginPath();
    roundRectPath(ctx, m + inset, m + inset, W - 2 * (m + inset), H - 2 * (m + inset), Math.max(0.8, R - 1.5 - inset * 0.5));
  };
  panel(0);
  ctx.fillStyle = BACK;
  ctx.fill();

  // diamond lattice, anchored on the centre so a 180° turn maps it onto itself
  const dx = 8.2;
  const dy = 11.48;
  ctx.save();
  panel(4.6);
  ctx.clip();
  ctx.strokeStyle = BACK_LINE;
  ctx.lineWidth = 0.35;
  ctx.beginPath();
  for (let k = -12; k <= 12; k++) {
    const x = 50 + k * dx;
    for (const dir of [1, -1]) {
      ctx.moveTo(x - dir * 10 * dx, 70 - 10 * dy);
      ctx.lineTo(x + dir * 10 * dx, 70 + 10 * dy);
    }
  }
  ctx.stroke();
  for (let i = -12; i <= 12; i++) {
    for (let j = -12; j <= 12; j++) {
      const x = 50 + (i * dx) / 2;
      const y = 70 + (j * dy) / 2;
      if ((i + j) % 2 === 0) rosette(ctx, x, y, 1.9, CREAM);
      else dot(ctx, x, y, 0.55, GOLD);
    }
  }
  ctx.restore();

  // inner ornamental border: two lines with a row of gold dots between
  ctx.lineCap = 'round';
  panel(1.6);
  ctx.strokeStyle = CREAM;
  ctx.lineWidth = 0.55;
  ctx.stroke();
  panel(4.4);
  ctx.lineWidth = 0.3;
  ctx.stroke();
  ctx.save();
  ctx.setLineDash([0.001, 1.5]);
  panel(3);
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.restore();

  // centre medallion
  const oval = (rx: number, ry: number): void => {
    ctx.beginPath();
    ctx.ellipse(50, 70, rx, ry, 0, 0, Math.PI * 2);
  };
  oval(15, 19);
  ctx.fillStyle = BACK;
  ctx.fill();
  ctx.strokeStyle = CREAM;
  ctx.lineWidth = 0.7;
  ctx.stroke();
  oval(13, 17);
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 0.35;
  ctx.stroke();
  ctx.save();
  ctx.setLineDash([0.001, 1.4]);
  oval(16.6, 20.6);
  ctx.strokeStyle = CREAM;
  ctx.lineWidth = 0.7;
  ctx.stroke();
  ctx.restore();
  // eight-point star of leaves with a rosette in the middle
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    leaf(ctx, 50, 70, k % 2 === 0 ? 11 : 7.5, a, k % 2 === 0 ? CREAM : GOLD);
  }
  dot(ctx, 50, 70, 3, BACK);
  rosette(ctx, 50, 70, 2.6, GOLD_LIGHT);
  // small curls at the four ends of the oval
  mirrored(ctx, () => {
    mirroredX(ctx, () => curl(ctx, 48.8, 47, 5, Math.PI + 0.6, CREAM));
  });
  ctx.restore();
  addGrain(ctx, 6);
}
