// Dev-only preview of the card art: not part of the production build.
import { RANKS, SUITS, cardName, type Card, type Rank } from '../src/core/deck';
import { drawCardBack, drawCardFace, TEXTURE_H, TEXTURE_W } from '../src/scene/cardArt';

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

function section(title: string, cards: Card[], back = false): void {
  const heading = document.createElement('h2');
  heading.textContent = title;
  const row = document.createElement('div');
  row.className = 'row';
  root.append(heading, row);
  if (back) tile(row, 'Back', drawCardBack);
  for (const card of cards) tile(row, cardName(card), (ctx) => drawCardFace(ctx, card));
}

const ranks = (list: readonly Rank[], suit: Card['suit']): Card[] => list.map((rank) => ({ rank, suit }));

section('Back', [], true);
section('Aces', SUITS.map((suit) => ({ rank: 'A' as const, suit })));
section('Spades A–K', ranks(RANKS, 'S'));
section('Hearts K, Q, J', ranks(['K', 'Q', 'J'], 'H'));
section('Diamonds 2–10', ranks(RANKS.slice(1, 10), 'D'));
