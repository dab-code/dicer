// Dev-only preview of the card art: not part of the production build.
import { RANKS, SUITS, cardName, type Card } from '../src/core/deck';
import { drawCardBack, drawCardFace, loadCardFont, TEXTURE_H, TEXTURE_W } from '../src/scene/cardArt';

const root = document.getElementById('cards')!;

function tile(row: HTMLElement, label: string, paint: (ctx: CanvasRenderingContext2D) => void): void {
  const canvas = document.createElement('canvas');
  canvas.width = TEXTURE_W;
  canvas.height = TEXTURE_H;
  paint(canvas.getContext('2d')!);
  const figure = document.createElement('figure');
  const caption = document.createElement('figcaption');
  caption.textContent = label;
  figure.append(canvas, caption);
  row.append(figure);
}

function section(title: string): HTMLElement {
  const heading = document.createElement('h2');
  heading.textContent = title;
  const row = document.createElement('div');
  row.className = 'row';
  root.append(heading, row);
  return row;
}

if (!(await loadCardFont())) console.warn('Card index font did not load: fallback serif');
tile(section('Back'), 'Back', drawCardBack);
const SUIT_TITLE = { S: 'Spades', H: 'Hearts', D: 'Diamonds', C: 'Clubs' } as const;
for (const suit of SUITS) {
  const row = section(SUIT_TITLE[suit]);
  for (const rank of RANKS) {
    const card: Card = { rank, suit };
    tile(row, cardName(card), (ctx) => drawCardFace(ctx, card));
  }
}
