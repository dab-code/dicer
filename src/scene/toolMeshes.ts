// Meshes for the solo tools (S4): coin, card deck and drawn card. Every
// texture is painted on a canvas; disposeToolMesh frees geometry, materials
// and textures of one mesh.
import * as THREE from 'three';
import { isRed, SUIT_SYMBOL, type Card } from '../core/deck';

export const COIN_RADIUS = 1;
export const COIN_HALF_HEIGHT = 0.09;
export const CARD_W = 2;
export const CARD_H = 2.8;
export const CARD_T = 0.03;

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
const TEX_W = 256;
const TEX_H = Math.round((TEX_W * CARD_H) / CARD_W);

function cardBack(): THREE.CanvasTexture {
  return canvasTexture(TEX_W, TEX_H, (ctx) => {
    ctx.fillStyle = '#fffefb';
    ctx.fillRect(0, 0, TEX_W, TEX_H);
    const m = 14;
    ctx.fillStyle = '#38456e';
    ctx.fillRect(m, m, TEX_W - 2 * m, TEX_H - 2 * m);
    ctx.save();
    ctx.beginPath();
    ctx.rect(m, m, TEX_W - 2 * m, TEX_H - 2 * m);
    ctx.clip();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 3;
    for (let d = -TEX_H; d < TEX_W + TEX_H; d += 22) {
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
  return canvasTexture(TEX_W, TEX_H, (ctx) => {
    ctx.fillStyle = '#fffefb';
    ctx.fillRect(0, 0, TEX_W, TEX_H);
    ctx.strokeStyle = '#e6e4dd';
    ctx.lineWidth = 4;
    ctx.strokeRect(8, 8, TEX_W - 16, TEX_H - 16);

    const color = isRed(card) ? '#c8303f' : '#1f1f23';
    const suit = SUIT_SYMBOL[card.suit];
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const corner = (): void => {
      ctx.font = `700 ${card.rank === '10' ? 40 : 46}px ${FONT}`;
      ctx.fillText(card.rank, 40, 46);
      ctx.font = `400 40px ${FONT}`;
      ctx.fillText(suit, 40, 90);
    };
    corner();
    ctx.save();
    ctx.translate(TEX_W, TEX_H);
    ctx.rotate(Math.PI);
    corner();
    ctx.restore();

    const isFace = card.rank === 'J' || card.rank === 'Q' || card.rank === 'K';
    ctx.font = `400 ${card.rank === 'A' ? 150 : 110}px ${FONT}`;
    ctx.fillText(suit, TEX_W / 2, TEX_H / 2 + (isFace ? -24 : 6));
    if (isFace) {
      ctx.font = `700 60px ${FONT}`;
      ctx.fillText(card.rank, TEX_W / 2, TEX_H / 2 + 70);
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
