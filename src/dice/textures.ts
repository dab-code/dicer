import * as THREE from 'three';
import type { DieSpec } from './geometryData';
import { computeFaceLayout } from './faceLayout';

const ATLAS_SIZE = 1024;

export interface DiceSet {
  id: string;
  name: string;
  base: string;
  text: string;
}

/** Selectable dice colorways: muted ink tones, vivid candy, and light sets. */
export const DICE_SETS: DiceSet[] = [
  { id: 'ink', name: 'Ink', base: '#2b2b2e', text: '#ffffff' },
  { id: 'crimson', name: 'Crimson', base: '#8e2f39', text: '#ffffff' },
  { id: 'indigo', name: 'Indigo', base: '#38456e', text: '#ffffff' },
  { id: 'forest', name: 'Forest', base: '#2f5d46', text: '#ffffff' },
  { id: 'ochre', name: 'Ochre', base: '#a06b22', text: '#ffffff' },
  { id: 'plum', name: 'Plum', base: '#5d3a64', text: '#ffffff' },
  { id: 'cherry', name: 'Cherry', base: '#e2384a', text: '#ffffff' },
  { id: 'cobalt', name: 'Cobalt', base: '#2563eb', text: '#ffffff' },
  { id: 'emerald', name: 'Emerald', base: '#10a35e', text: '#ffffff' },
  { id: 'tangerine', name: 'Tangerine', base: '#f97316', text: '#ffffff' },
  { id: 'bone', name: 'Bone', base: '#ece6d9', text: '#26262a' },
  { id: 'sky', name: 'Sky', base: '#cfe3f5', text: '#26262a' },
];

export const DEFAULT_SET_ID = 'ink';

/** Surface finish; combines with any colour set. */
export interface DiceMaterial {
  id: string;
  name: string;
}

export const DICE_MATERIALS: DiceMaterial[] = [
  { id: 'plastic', name: 'Plastic' },
  { id: 'metal', name: 'Metal' },
  { id: 'resin', name: 'Resin' },
  { id: 'stone', name: 'Stone' },
];

export const DEFAULT_MATERIAL_ID = 'plastic';

export function getDiceMaterial(id: string): DiceMaterial {
  return DICE_MATERIALS.find((m) => m.id === id) ?? DICE_MATERIALS[0]!;
}

// Generated reflection map (set once by the renderer); metal and resin use it.
let environment: THREE.Texture | null = null;

export function setDiceEnvironment(texture: THREE.Texture): void {
  environment = texture;
}

export function getDiceEnvironment(): THREE.Texture | null {
  return environment;
}

export function getDiceSet(id: string): DiceSet {
  return DICE_SETS.find((set) => set.id === id) ?? DICE_SETS[0]!;
}

// --- color helpers -----------------------------------------------------------

function hexToRgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
}

/** amount > 0 blends toward white, < 0 toward black. */
function shade(hex: string, amount: number): string {
  const target = amount > 0 ? 255 : 0;
  const t = Math.abs(amount);
  const [r, g, b] = hexToRgb(hex);
  const mix = (c: number) => Math.round(c + (target - c) * t);
  return `#${((mix(r) << 16) | (mix(g) << 8) | mix(b)).toString(16).padStart(6, '0')}`;
}

function isLight(hex: string): boolean {
  const [r, g, b] = hexToRgb(hex);
  return 0.299 * r + 0.587 * g + 0.114 * b > 150;
}

/** The d100 tens die uses a shifted shade so percentile pairs stay tellable. */
function baseFor(spec: DieSpec, set: DiceSet): string {
  if (spec.type !== 'd10tens') return set.base;
  return isLight(set.base) ? shade(set.base, -0.22) : shade(set.base, 0.3);
}

// --- texture painting --------------------------------------------------------

/** Labels that read as another number upside down get an underline. */
function needsUnderline(label: string): boolean {
  return label === '6' || label === '9' || label === '60' || label === '90';
}

const toCanvas = (uv: { u: number; v: number }) => ({
  x: uv.u * ATLAS_SIZE,
  y: (1 - uv.v) * ATLAS_SIZE, // UV v-up → canvas y-down (flipY texture)
});

function drawLabel(
  ctx: CanvasRenderingContext2D,
  label: string,
  x: number,
  y: number,
  fontPx: number,
  color: string,
  angle = 0,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.font = `700 ${Math.round(fontPx)}px 'Arial', sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  const maxWidth = fontPx * 1.7;
  ctx.fillText(label, 0, 0, maxWidth);
  if (needsUnderline(label)) {
    const width = Math.min(ctx.measureText(label).width, maxWidth);
    ctx.lineWidth = Math.max(3, fontPx * 0.07);
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(-width / 2, fontPx * 0.62);
    ctx.lineTo(width / 2, fontPx * 0.62);
    ctx.stroke();
  }
  ctx.restore();
}

/** Base and number colour for a finish; the number always contrasts the base. */
function lookFor(spec: DieSpec, set: DiceSet, materialId: string): { base: string; text: string } {
  const base = baseFor(spec, set);
  if (materialId === 'plastic') return { base, text: set.text };
  // metal reflects dark surroundings, so lift it; stone is chalky
  const adjusted =
    materialId === 'metal' ? shade(base, 0.28) : materialId === 'stone' ? shade(base, 0.12) : base;
  return { base: adjusted, text: isLight(adjusted) ? '#1a1a1d' : '#ffffff' };
}

/** Random light and dark specks, drawn under the numbers. */
function paintSpeckle(ctx: CanvasRenderingContext2D, base: string): void {
  ctx.globalAlpha = 0.55;
  for (let i = 0; i < 9000; i++) {
    const amount = (Math.random() * 0.25 + 0.05) * (Math.random() < 0.5 ? 1 : -1);
    ctx.fillStyle = shade(base, amount);
    const r = Math.random() * 3.5 + 0.8;
    ctx.beginPath();
    ctx.arc(Math.random() * ATLAS_SIZE, Math.random() * ATLAS_SIZE, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

export function createDieTexture(
  spec: DieSpec,
  set: DiceSet,
  materialId = DEFAULT_MATERIAL_ID,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_SIZE;
  canvas.height = ATLAS_SIZE;
  const ctx = canvas.getContext('2d')!;
  const { base, text } = lookFor(spec, set, materialId);

  ctx.fillStyle = base;
  ctx.fillRect(0, 0, ATLAS_SIZE, ATLAS_SIZE);
  if (materialId === 'stone') paintSpeckle(ctx, base);

  for (let f = 0; f < spec.sides; f++) {
    const layout = computeFaceLayout(spec, f);
    const inradiusPx = layout.inradius * ATLAS_SIZE;

    if (spec.type === 'd4') {
      // base-numbered: along each edge, print the value of the face on the
      // other side, upright when that edge is at the bottom — so the rolled
      // (table-resting) face's value reads along the bottom of every visible
      // face
      const loop = spec.faces[f]!;
      layout.edges.forEach((edge, k) => {
        const a = loop[k]!;
        const b = loop[(k + 1) % loop.length]!;
        const neighbor = spec.faces.findIndex(
          (other, g) => g !== f && other.includes(a) && other.includes(b),
        );
        const p = toCanvas(edge);
        const inward = edge.angle + Math.PI; // text-up points away from the edge
        const canvasAngle = Math.atan2(-Math.sin(inward), Math.cos(inward));
        drawLabel(
          ctx,
          String(spec.faceValues[neighbor]!),
          p.x,
          p.y,
          inradiusPx * 0.52,
          text,
          canvasAngle + Math.PI / 2,
        );
      });
    } else {
      const p = toCanvas(layout.centroid);
      const isTwoDigit = spec.faceLabels[f]!.length > 1;
      const fontPx = inradiusPx * (isTwoDigit ? 0.95 : 1.25);
      drawLabel(ctx, spec.faceLabels[f]!, p.x, p.y, fontPx, text);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export function createDieMaterial(
  spec: DieSpec,
  set: DiceSet,
  materialId = DEFAULT_MATERIAL_ID,
): THREE.MeshStandardMaterial {
  const map = createDieTexture(spec, set, materialId);
  switch (materialId) {
    case 'metal':
      return new THREE.MeshStandardMaterial({
        map,
        roughness: 0.28,
        metalness: 0.9,
        envMap: environment,
        envMapIntensity: 1,
      });
    case 'resin':
      // transparency + clearcoat: far cheaper than transmission
      return new THREE.MeshPhysicalMaterial({
        map,
        roughness: 0.15,
        metalness: 0,
        transparent: true,
        opacity: 0.86,
        clearcoat: 1,
        clearcoatRoughness: 0.05,
        envMap: environment,
        envMapIntensity: 0.6,
      });
    case 'stone':
      return new THREE.MeshStandardMaterial({ map, roughness: 0.95, metalness: 0 });
    default:
      return new THREE.MeshStandardMaterial({ map, roughness: 0.35, metalness: 0.05 });
  }
}
