// Meshes for the solo tools (S4): coin, card deck and drawn card. Every
// texture is painted on a canvas; disposeToolMesh frees geometry, materials
// and textures of one mesh.
import * as THREE from 'three';
import type { Card } from '../core/deck';
import { getDiceEnvironment } from '../dice/textures';
import {
  CORNER_FRACTION,
  drawCardBack,
  drawCardFace,
  loadCardFace,
  readyCardFace,
  TEXTURE_H,
  TEXTURE_W,
} from './cardArt';
import {
  buildCoinFace,
  buildPhotoFace,
  METAL_EDGE,
  reededEdgeNormal,
  type CoinFaceArt,
  type CoinFaceMaps,
} from './coinArt';
import { loadCoinPhotos, type CoinPhotos } from './coinPhoto';

// about 3x a d6 across, so the relief reads on a phone
export const COIN_RADIUS = 1.9;
// a little thicker than a real coin, so the reeded edge shows
export const COIN_HALF_HEIGHT = 0.14;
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
// Sculpted relief faces from coinArt: Life (heads, local +Y) and Death
// (tails, local −Y). Each face material has an albedo, a normal and a
// roughness map, and reflects the generated room environment.
//
// UV check (three.js CylinderGeometry caps): a cap point (x, z) = r(sinθ, cosθ)
// gets uv (0.5 + cosθ/2, 0.5 ± sinθ/2), "+" on the top cap. So +u is local +Z
// on both caps, and +v is local +X on the top cap and local −X on the bottom
// cap. Seen from outside each cap, +u points right when +v points up, so
// the canvas shows upright and not mirrored, turned 90° (top: canvas up = local +X,
// bottom: canvas up = local −X). A flip about the Z axis shows both upright.
//
// Normal maps: there is no tangent attribute, so three.js builds the tangent
// frame per pixel from screen derivatives of position and uv (T along +u,
// B along +v). That frame follows the uv layout of each cap, turned or not,
// so the same normal-map convention (x = right, y = canvas top) is correct on
// both caps: no per-cap flip.

const COIN_REEDS = 150;
/** Relief depth in the shader on top of the normal-map strength. */
const COIN_NORMAL_SCALE = 1;

/** Face and edge materials, built once (about 0.1 s) and shared by every coin. */
let coinMaterials: THREE.MeshStandardMaterial[] | null = null;
let coinPhotos: CoinPhotos | null = null;
const liveCoins = new Set<THREE.Mesh>();
// Private builds: decode the coin photos early. Until they are ready (or when
// the build has none) the coin uses the code-drawn faces; a coin that is on the
// table when they arrive switches to them.
void loadCoinPhotos().then((photos) => {
  if (!photos) return;
  coinPhotos = photos;
  if (!coinMaterials) return;
  const old = coinMaterials;
  coinMaterials = null;
  const materials = ensureCoinMaterials();
  for (const mesh of liveCoins) mesh.material = materials;
  disposeMaterials(old);
});

function ensureCoinMaterials(): THREE.MeshStandardMaterial[] {
  const face = (art: CoinFaceArt): CoinFaceMaps =>
    coinPhotos ? buildPhotoFace(coinPhotos[art]) : buildCoinFace(art);
  // CylinderGeometry groups: side, top cap, bottom cap
  coinMaterials ??= [coinEdgeMaterial(), coinFaceMaterial(face('life')), coinFaceMaterial(face('death'))];
  return coinMaterials;
}

function dataTexture(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  srgb: boolean,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d')!.putImageData(new ImageData(data, width, height), 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function coinFaceMaterial(maps: CoinFaceMaps): THREE.MeshStandardMaterial {
  const s = maps.size;
  return new THREE.MeshStandardMaterial({
    map: dataTexture(maps.albedo, s, s, true),
    normalMap: dataTexture(maps.normal, s, s, false),
    normalScale: new THREE.Vector2(COIN_NORMAL_SCALE, COIN_NORMAL_SCALE),
    roughnessMap: dataTexture(maps.roughness, s, s, false),
    roughness: 1, // scaled by roughnessMap
    metalness: 1,
    envMap: getDiceEnvironment(),
    envMapIntensity: 1,
  });
}

function coinEdgeMaterial(): THREE.MeshStandardMaterial {
  const width = 16;
  const normalMap = dataTexture(reededEdgeNormal(width), width, 4, false);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.repeat.set(COIN_REEDS, 1);
  return new THREE.MeshStandardMaterial({
    color: METAL_EDGE,
    normalMap,
    roughness: 0.4,
    metalness: 1,
    envMap: getDiceEnvironment(),
    envMapIntensity: 1,
  });
}

/** Silver coin: Life on the local +Y cap (heads), Death on −Y (tails). */
export function createCoinMesh(): THREE.Mesh {
  const geometry = new THREE.CylinderGeometry(
    COIN_RADIUS,
    COIN_RADIUS,
    COIN_HALF_HEIGHT * 2,
    64,
  );
  const mesh = new THREE.Mesh(geometry, ensureCoinMaterials());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  liveCoins.add(mesh);
  return mesh;
}

function disposeMaterials(materials: THREE.MeshStandardMaterial[]): void {
  for (const m of materials) {
    m.map?.dispose();
    m.normalMap?.dispose();
    m.roughnessMap?.dispose();
    m.dispose();
  }
}

/** Remove a coin and free its geometry; the shared coin materials stay. */
export function disposeCoinMesh(mesh: THREE.Mesh, scene: THREE.Scene): void {
  liveCoins.delete(mesh);
  scene.remove(mesh);
  mesh.geometry.dispose();
}

// --- cards -------------------------------------------------------------------
// Card art (SVG faces, code-drawn back) lives in cardArt.ts. Card, deck and pile share one rounded slab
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
 * show the face upright (canvas top toward −Z). If the face image is not
 * decoded yet, the face is plain white and is painted once the image arrives
 * (unless the card was disposed meanwhile); then `onFaceReady` asks for a render.
 */
export function createCardMesh(card: Card, onFaceReady: () => void): THREE.Mesh {
  const img = readyCardFace(card);
  const face = artTexture((ctx) => drawCardFace(ctx, img));
  if (!img) {
    let disposed = false;
    face.addEventListener('dispose', () => (disposed = true));
    void loadCardFace(card).then((loaded) => {
      if (!loaded || disposed) return;
      drawCardFace((face.image as HTMLCanvasElement).getContext('2d')!, loaded);
      face.needsUpdate = true;
      onFaceReady(); // the scene renders on demand
    });
  }
  return cardMesh(CARD_T, [plain(CARD_EDGE), textured(cardBackTexture(), 0.55), textured(face, 0.5)]);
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
