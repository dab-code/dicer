// Meshes for the solo tools (S4): coin, card deck and drawn card. Every
// texture is painted on a canvas; disposeToolMesh frees geometry, materials
// and textures of one mesh.
import * as THREE from 'three';
import { isRed, SUIT_SYMBOL, type Card } from '../core/deck';

export const COIN_RADIUS = 1;
export const COIN_HALF_HEIGHT = 0.09;
// about 40-45 % of the table's short side (11): the card reads well on a phone
export const CARD_W = 4.8;
export const CARD_H = 6.72;
export const CARD_T = 0.05;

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

const BRASS = '#c9a24a';

function coinFace(letter: string): THREE.CanvasTexture {
  const s = 256;
  return canvasTexture(s, s, (ctx) => {
    ctx.fillStyle = BRASS;
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = '#8a6a22';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(s / 2, s / 2, s * 0.4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#5c4512';
    ctx.font = `700 ${s * 0.46}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(letter, s / 2, s / 2 + s * 0.02);
  });
}

/** Thin brass cylinder; "H" on the local +Y cap (heads), "T" on −Y. */
export function createCoinMesh(): THREE.Mesh {
  const geometry = new THREE.CylinderGeometry(
    COIN_RADIUS,
    COIN_RADIUS,
    COIN_HALF_HEIGHT * 2,
    48,
  );
  // CylinderGeometry groups: side, top cap, bottom cap
  const mesh = new THREE.Mesh(geometry, [
    plain('#a8853a', 0.4, 0.4),
    textured(coinFace('H'), 0.4, 0.3),
    textured(coinFace('T'), 0.4, 0.3),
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

export function disposeToolMesh(mesh: THREE.Mesh, scene: THREE.Scene): void {
  scene.remove(mesh);
  mesh.geometry.dispose();
  const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  for (const material of new Set(materials)) {
    (material as THREE.MeshStandardMaterial).map?.dispose();
    material.dispose();
  }
}
