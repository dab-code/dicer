// Dev-only preview of the card art: not part of the production build.
import { JOKERS, RANKS, SUITS, cardName, type Card } from '../src/core/deck';
import { drawCardBack, drawCardFace, loadCardFace, TEXTURE_H, TEXTURE_W } from '../src/scene/cardArt';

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

/** Load each face through the app's loader, one after the other (its cache is small). */
async function faceTile(row: HTMLElement, card: Card): Promise<void> {
  const img = await loadCardFace(card);
  if (!img) console.warn(`No face for ${cardName(card)}`);
  tile(row, cardName(card), (ctx) => drawCardFace(ctx, img));
}

tile(section('Back'), 'Back', drawCardBack);
const SUIT_TITLE = { S: 'Spades', H: 'Hearts', D: 'Diamonds', C: 'Clubs' } as const;
for (const suit of SUITS) {
  const row = section(SUIT_TITLE[suit]);
  for (const rank of RANKS) await faceTile(row, { rank, suit });
}
const jokers = section('Jokers');
for (const joker of JOKERS) await faceTile(jokers, joker);
