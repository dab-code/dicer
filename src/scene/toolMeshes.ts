// Meshes for the solo tools (S4): coin, card deck and drawn card. Every
// texture is painted on a canvas; disposeToolMesh frees geometry, materials
// and textures of one mesh.
import * as THREE from 'three';
import { isRed, SUIT_SYMBOL, type Card } from '../core/deck';

// about 3x a d6 across, so the engraving reads on a phone
export const COIN_RADIUS = 1.9;
export const COIN_HALF_HEIGHT = 0.12;
// about 40-45 % of the table's short side (11): the card reads well on a phone
export const CARD_W = 4.8;
export const CARD_H = 6.72;
export const CARD_T = 0.02;

const FONT = `'Arial', sans-serif`;

function canvasTexture(
  width: number,
  height: number,
  paint: (ctx: CanvasRenderingContext2D) => void,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext('2d')!);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

const plain = (color: string, roughness = 0.6, metalness = 0): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness });

const textured = (map: THREE.Texture, roughness = 0.6, metalness = 0): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ map, roughness, metalness });

// --- coin --------------------------------------------------------------------
// Engraved brass faces drawn with canvas paths: Angel (heads, local +Y) and
// Death (tails, local −Y), each with a Latin legend around the rim.
//
// UV check (three.js CylinderGeometry caps): a cap point (x, z) = r(sinθ, cosθ)
// gets uv (0.5 + cosθ/2, 0.5 ± sinθ/2), "+" on the top cap. Seen from outside,
// the canvas maps to each cap by a 90° turn (top: clockwise, bottom:
// counter-clockwise), never by a mirror, so no face needs a horizontal flip.
// The top canvas "up" is local +X and the bottom one is local −X: a flip about
// the horizontal Z axis shows both faces upright the same way.

const METAL_HI = '#ddb965';
const METAL_LO = '#b48d3c';
const LINE = '#5a4313';
const LIGHT = '#f3dd9b';
const SERIF = `Georgia, 'Times New Roman', serif`;

/** Draw twice: a light copy shifted down-right, then the dark lines (engraved look). */
function engrave(ctx: CanvasRenderingContext2D, draw: (color: string) => void): void {
  ctx.save();
  ctx.translate(2.5, 2.5);
  draw(LIGHT);
  ctx.restore();
  draw(LINE);
}

/** Letters on a circle of radius `r`, centred on the top, upright there. */
function rimText(ctx: CanvasRenderingContext2D, text: string, c: number, r: number): void {
  ctx.font = `700 44px ${SERIF}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const spacing = 5;
  const widths = [...text].map((ch) => ctx.measureText(ch).width + spacing);
  let a = -Math.PI / 2 - widths.reduce((x, y) => x + y, 0) / r / 2;
  [...text].forEach((ch, i) => {
    const w = widths[i]! / r;
    const mid = a + w / 2;
    ctx.save();
    ctx.translate(c + r * Math.cos(mid), c + r * Math.sin(mid));
    ctx.rotate(mid + Math.PI / 2);
    ctx.fillText(ch, 0, 0);
    ctx.restore();
    a += w;
  });
}

type Figure = (ctx: CanvasRenderingContext2D, c: number, color: string) => void;

function coinFace(legend: string, figure: Figure): THREE.CanvasTexture {
  const s = 512;
  const c = s / 2;
  return canvasTexture(s, s, (ctx) => {
    const grad = ctx.createRadialGradient(c - 60, c - 60, 20, c, c, c);
    grad.addColorStop(0, METAL_HI);
    grad.addColorStop(1, METAL_LO);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, s, s);

    // raised rim: a lighter band with a dark inner edge
    ctx.lineWidth = 22;
    ctx.strokeStyle = '#d4b05c';
    ctx.beginPath();
    ctx.arc(c, c, c - 11, 0, Math.PI * 2);
    ctx.stroke();
    engrave(ctx, (color) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(c, c, c - 23, 0, Math.PI * 2);
      ctx.stroke();
      // dot ring inside the rim
      ctx.fillStyle = color;
      for (let i = 0; i < 90; i++) {
        const a = (i / 90) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(c + 222 * Math.cos(a), c + 222 * Math.sin(a), 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
      // line ring inside the legend
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(c, c, 158, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = color;
      rimText(ctx, legend, c, 189);
    });
    engrave(ctx, (color) => figure(ctx, c, color));
  });
}

/** Front-view skull over crossed bones. */
function drawSkull(ctx: CanvasRenderingContext2D, c: number, color: string): void {
  const dark = color === LINE;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // crossed bones behind the skull
  for (const dir of [1, -1]) {
    // lower ends below the jaw, upper ends out beside the cheeks
    const x1 = c - 88 * dir;
    const x2 = c + 112 * dir;
    const y1 = c + 110;
    const y2 = c + 15;
    ctx.strokeStyle = color;
    ctx.lineWidth = 22;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    if (dark) {
      ctx.strokeStyle = METAL_HI;
      ctx.lineWidth = 14;
      ctx.stroke();
    }
    ctx.fillStyle = color;
    for (const [x, y] of [
      [x1, y1],
      [x2, y2],
    ] as const) {
      ctx.beginPath();
      ctx.arc(x - 7, y, 10, 0, Math.PI * 2);
      ctx.arc(x + 7, y, 10, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // cranium and jaw
  ctx.beginPath();
  ctx.arc(c, c - 40, 88, Math.PI * 0.82, Math.PI * 0.18);
  ctx.lineTo(c + 58, c + 45);
  ctx.lineTo(c + 46, c + 88);
  ctx.lineTo(c - 46, c + 88);
  ctx.lineTo(c - 58, c + 45);
  ctx.closePath();
  ctx.fillStyle = dark ? METAL_HI : color;
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.fillStyle = color;
  // eye sockets
  for (const dir of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(c + 36 * dir, c - 25, 25, 22, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // nose cavity
  ctx.beginPath();
  ctx.moveTo(c, c + 2);
  ctx.lineTo(c - 13, c + 32);
  ctx.lineTo(c + 13, c + 32);
  ctx.closePath();
  ctx.fill();
  // teeth row
  ctx.lineWidth = 3;
  ctx.strokeRect(c - 38, c + 50, 76, 30);
  ctx.beginPath();
  ctx.moveTo(c - 38, c + 65);
  ctx.lineTo(c + 38, c + 65);
  for (let x = c - 25; x < c + 38; x += 12.7) {
    ctx.moveTo(x, c + 50);
    ctx.lineTo(x, c + 80);
  }
  ctx.stroke();
}

/** Front-view angel: halo, head, spread wings, robe. */
function drawAngel(ctx: CanvasRenderingContext2D, c: number, color: string): void {
  const fill = color === LINE ? METAL_HI : color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = color;
  ctx.lineWidth = 4;
  const shape = (path: () => void): void => {
    ctx.beginPath();
    path();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.stroke();
  };
  // wings: draw the right one, mirror it for the left
  for (const dir of [1, -1]) {
    ctx.save();
    ctx.translate(c, 0);
    ctx.scale(dir, 1);
    shape(() => {
      ctx.moveTo(14, c - 28);
      ctx.quadraticCurveTo(62, c - 112, 118, c - 80);
      ctx.quadraticCurveTo(108, c - 18, 38, c + 38);
      ctx.closePath();
    });
    ctx.beginPath();
    for (const [x, y] of [
      [104, c - 58],
      [86, c - 28],
      [62, c + 6],
    ] as const) {
      ctx.moveTo(22, c - 20);
      ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();
  }
  // robe with folds
  shape(() => {
    ctx.moveTo(c - 18, c - 40);
    ctx.lineTo(c + 18, c - 40);
    ctx.lineTo(c + 56, c + 112);
    ctx.quadraticCurveTo(c, c + 124, c - 56, c + 112);
    ctx.closePath();
  });
  ctx.beginPath();
  ctx.moveTo(c, c - 18);
  ctx.lineTo(c, c + 112);
  ctx.moveTo(c - 8, c);
  ctx.lineTo(c - 28, c + 108);
  ctx.moveTo(c + 8, c);
  ctx.lineTo(c + 28, c + 108);
  ctx.stroke();
  // head and halo
  shape(() => ctx.arc(c, c - 64, 22, 0, Math.PI * 2));
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.ellipse(c, c - 98, 30, 9, 0, 0, Math.PI * 2);
  ctx.stroke();
}

/** Thin brass cylinder: Angel on the local +Y cap (heads), Death on −Y (tails). */
export function createCoinMesh(): THREE.Mesh {
  const geometry = new THREE.CylinderGeometry(
    COIN_RADIUS,
    COIN_RADIUS,
    COIN_HALF_HEIGHT * 2,
    64,
  );
  // CylinderGeometry groups: side, top cap, bottom cap
  const mesh = new THREE.Mesh(geometry, [
    plain('#a8853a', 0.4, 0.4),
    textured(coinFace('MEMENTO VIVERE', drawAngel), 0.4, 0.3),
    textured(coinFace('MORS CERTA · HORA INCERTA', drawSkull), 0.4, 0.3),
  ]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

// --- cards -------------------------------------------------------------------

const CARD_EDGE = '#f1ede3';
const TEX_W = 512; // sharp at the large card size on high-DPR phones
const TEX_H = Math.round((TEX_W * CARD_H) / CARD_W);

function cardBack(): THREE.CanvasTexture {
  return canvasTexture(TEX_W, TEX_H, (ctx) => {
    ctx.fillStyle = '#fffefb';
    ctx.fillRect(0, 0, TEX_W, TEX_H);
    const m = TEX_W * 0.055;
    ctx.fillStyle = '#38456e';
    ctx.fillRect(m, m, TEX_W - 2 * m, TEX_H - 2 * m);
    ctx.save();
    ctx.beginPath();
    ctx.rect(m, m, TEX_W - 2 * m, TEX_H - 2 * m);
    ctx.clip();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = TEX_W * 0.012;
    const step = TEX_W * 0.086;
    for (let d = -TEX_H; d < TEX_W + TEX_H; d += step) {
      ctx.beginPath();
      ctx.moveTo(d, 0);
      ctx.lineTo(d + TEX_H, TEX_H);
      ctx.moveTo(d, TEX_H);
      ctx.lineTo(d + TEX_H, 0);
      ctx.stroke();
    }
    ctx.restore();
  });
}

function cardFace(card: Card): THREE.CanvasTexture {
  const w = TEX_W;
  return canvasTexture(w, TEX_H, (ctx) => {
    ctx.fillStyle = '#fffefb';
    ctx.fillRect(0, 0, w, TEX_H);
    ctx.strokeStyle = '#e6e4dd';
    ctx.lineWidth = w * 0.016;
    ctx.strokeRect(w * 0.03, w * 0.03, w - w * 0.06, TEX_H - w * 0.06);

    const color = isRed(card) ? '#c8303f' : '#1f1f23';
    const suit = SUIT_SYMBOL[card.suit];
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // large corner index: rank over suit, readable when the card is small on screen
    const corner = (): void => {
      ctx.font = `700 ${w * (card.rank === '10' ? 0.2 : 0.24)}px ${FONT}`;
      ctx.fillText(card.rank, w * 0.17, w * 0.18);
      ctx.font = `400 ${w * 0.2}px ${FONT}`;
      ctx.fillText(suit, w * 0.17, w * 0.4);
    };
    corner();
    ctx.save();
    ctx.translate(w, TEX_H);
    ctx.rotate(Math.PI);
    corner();
    ctx.restore();

    const isFace = card.rank === 'J' || card.rank === 'Q' || card.rank === 'K';
    ctx.font = `400 ${w * (card.rank === 'A' ? 0.6 : 0.44)}px ${FONT}`;
    ctx.fillText(suit, w / 2, TEX_H / 2 + (isFace ? -w * 0.1 : w * 0.02));
    if (isFace) {
      ctx.font = `700 ${w * 0.26}px ${FONT}`;
      ctx.fillText(card.rank, w / 2, TEX_H / 2 + w * 0.27);
    }
  });
}

/**
 * Drawn card: back on local +Y, face on local −Y. Rotate π about local X to
 * show the face upright (canvas top toward −Z).
 */
export function createCardMesh(card: Card): THREE.Mesh {
  const edge = plain(CARD_EDGE);
  // BoxGeometry material order: +x, −x, +y, −y, +z, −z
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(CARD_W, CARD_T, CARD_H), [
    edge,
    edge,
    textured(cardBack()),
    textured(cardFace(card), 0.5),
    edge,
    edge,
  ]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** Deck block of unit height with the card back on top; scale.y sets the height. */
export function createDeckMesh(): THREE.Mesh {
  const edge = plain(CARD_EDGE, 0.8);
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(CARD_W, 1, CARD_H), [
    edge,
    edge,
    textured(cardBack()),
    edge,
    edge,
    edge,
  ]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** Discard pile body of unit height (card edges all round); scale.y sets the height. */
export function createPileMesh(): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(CARD_W, 1, CARD_H), plain(CARD_EDGE, 0.8));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function disposeToolMesh(mesh: THREE.Mesh, scene: THREE.Scene): void {
  scene.remove(mesh);
  mesh.geometry.dispose();
  const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  for (const material of new Set(materials)) {
    (material as THREE.MeshStandardMaterial).map?.dispose();
    material.dispose();
  }
}
