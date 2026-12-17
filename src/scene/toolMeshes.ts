// Meshes for the solo tools (S4): coin, card deck and drawn card. Every
// texture is painted on a canvas; disposeToolMesh frees geometry, materials
// and textures of one mesh.
import * as THREE from 'three';
import type { Card } from '../core/deck';
import {
  CORNER_FRACTION,
  drawCardBack,
  drawCardFace,
  TEXTURE_H,
  TEXTURE_W,
} from './cardArt';

// about 3x a d6 across, so the engraving reads on a phone
export const COIN_RADIUS = 1.9;
export const COIN_HALF_HEIGHT = 0.12;
// about 40-45 % of the table's short side (11): the card reads well on a phone
export const CARD_W = 4.8;
export const CARD_H = 6.72;
export const CARD_T = 0.02;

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
// Card art lives in cardArt.ts. Card, deck and pile share one rounded slab
// geometry (cardSlabGeometry) with three groups: 0 sides, 1 top (+Y), 2 bottom (−Y).

const CARD_EDGE = '#efe9dc';
const CORNER_R = CORNER_FRACTION * CARD_W;
const CORNER_SEGMENTS = 8;
/** Paper thickness shown by the lines on the deck and pile sides. */
const PAPER_STEP = 0.016;
const LINES_PER_TILE = 2;

/** The one back texture for every card, deck and pile; never disposed. */
let backTexture: THREE.CanvasTexture | null = null;

function artTexture(paint: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const texture = canvasTexture(TEXTURE_W, TEXTURE_H, paint);
  texture.anisotropy = 8;
  return texture;
}

function cardBackTexture(): THREE.CanvasTexture {
  backTexture ??= artTexture(drawCardBack);
  return backTexture;
}

/** Fine dark lines on off-white, LINES_PER_TILE cards per texture tile (repeats in v). */
function stackSideTexture(): THREE.CanvasTexture {
  const band = 16;
  const texture = canvasTexture(4, band * LINES_PER_TILE, (ctx) => {
    for (let i = 0; i < LINES_PER_TILE; i++) {
      const y = i * band;
      ctx.fillStyle = CARD_EDGE;
      ctx.fillRect(0, y, 4, band);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, y + 1, 4, 2);
      ctx.fillStyle = '#8f8676';
      ctx.fillRect(0, y + band - 3, 4, 2);
    }
  });
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

/**
 * Rounded-rectangle slab, CARD_W x CARD_H in XZ and `thickness` in Y.
 * UVs: the top face (+Y) shows the canvas upright when seen from above with
 * canvas top toward −Z; the bottom face (−Y) has canvas top toward +Z and
 * canvas right toward +X, so after a π turn about X it shows upright from
 * above with canvas top toward −Z (same as the old BoxGeometry faces). Sides:
 * v runs 0 → 1 from bottom to top.
 */
export function cardSlabGeometry(thickness: number): THREE.BufferGeometry {
  // outline in XZ, angle θ from +X toward +Z, one quarter circle per corner
  const outline: { x: number; z: number; nx: number; nz: number }[] = [];
  const hx = CARD_W / 2 - CORNER_R;
  const hz = CARD_H / 2 - CORNER_R;
  const centres = [
    [hx, hz],
    [-hx, hz],
    [-hx, -hz],
    [hx, -hz],
  ] as const;
  centres.forEach(([cx, cz], k) => {
    for (let i = 0; i <= CORNER_SEGMENTS; i++) {
      const a = ((k + i / CORNER_SEGMENTS) * Math.PI) / 2;
      const nx = Math.cos(a);
      const nz = Math.sin(a);
      outline.push({ x: cx + CORNER_R * nx, z: cz + CORNER_R * nz, nx, nz });
    }
  });
  const n = outline.length;
  const y = thickness / 2;
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const vertex = (px: number, py: number, pz: number, nx: number, ny: number, nz: number, u: number, v: number): number => {
    position.push(px, py, pz);
    normal.push(nx, ny, nz);
    uv.push(u, v);
    return position.length / 3 - 1;
  };
  const geometry = new THREE.BufferGeometry();

  // sides: rising θ walks the outline so that (B_i, T_i+1, B_i+1) faces outward
  for (const p of outline) {
    vertex(p.x, -y, p.z, p.nx, 0, p.nz, 0.5, 0);
    vertex(p.x, y, p.z, p.nx, 0, p.nz, 0.5, 1);
  }
  for (let i = 0; i < n; i++) {
    const b0 = 2 * i;
    const b1 = 2 * ((i + 1) % n);
    index.push(b0, b1 + 1, b1, b0, b0 + 1, b1 + 1);
  }
  geometry.addGroup(0, index.length, 0);

  // top and bottom: triangle fans from the centre (the outline is convex)
  for (const side of [1, -1]) {
    const start = index.length;
    const u = (x: number): number => (x + CARD_W / 2) / CARD_W;
    const v = (z: number): number => (side > 0 ? CARD_H / 2 - z : z + CARD_H / 2) / CARD_H;
    const c = vertex(0, side * y, 0, 0, side, 0, 0.5, 0.5);
    for (const p of outline) vertex(p.x, side * y, p.z, 0, side, 0, u(p.x), v(p.z));
    for (let i = 0; i < n; i++) {
      const a = c + 1 + i;
      const b = c + 1 + ((i + 1) % n);
      // (c, a, b) faces −Y for rising θ
      if (side > 0) index.push(c, b, a);
      else index.push(c, a, b);
    }
    geometry.addGroup(start, index.length - start, side > 0 ? 1 : 2);
  }

  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  return geometry;
}

function cardMesh(thickness: number, materials: THREE.Material[]): THREE.Mesh {
  const mesh = new THREE.Mesh(cardSlabGeometry(thickness), materials);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Drawn card: back on local +Y, face on local −Y. Rotate π about local X to
 * show the face upright (canvas top toward −Z).
 */
export function createCardMesh(card: Card): THREE.Mesh {
  return cardMesh(CARD_T, [
    plain(CARD_EDGE),
    textured(cardBackTexture(), 0.55),
    textured(artTexture((ctx) => drawCardFace(ctx, card)), 0.5),
  ]);
}

/** Deck block of unit height with the card back on top; set the height with setStackHeight. */
export function createDeckMesh(): THREE.Mesh {
  return cardMesh(1, [
    textured(stackSideTexture(), 0.8),
    textured(cardBackTexture(), 0.55),
    plain(CARD_EDGE, 0.8),
  ]);
}

/** Discard pile body of unit height (card edges all round); set the height with setStackHeight. */
export function createPileMesh(): THREE.Mesh {
  const edge = plain(CARD_EDGE, 0.8);
  return cardMesh(1, [textured(stackSideTexture(), 0.8), edge, edge]);
}

/** Scale a deck or pile block to `height` and keep one side line per card. */
export function setStackHeight(mesh: THREE.Mesh, height: number): void {
  mesh.scale.y = height;
  const sides = (mesh.material as THREE.MeshStandardMaterial[])[0]!;
  sides.map!.repeat.y = height / (PAPER_STEP * LINES_PER_TILE);
}

export function disposeToolMesh(mesh: THREE.Mesh, scene: THREE.Scene): void {
  scene.remove(mesh);
  mesh.geometry.dispose();
  const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  for (const material of new Set(materials)) {
    const map = (material as THREE.MeshStandardMaterial).map;
    if (map !== backTexture) map?.dispose(); // the shared card back stays
    material.dispose();
  }
}
