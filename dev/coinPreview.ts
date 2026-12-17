// Dev-only coin art review: shows the maps the app builds, as 2D canvases,
// plus a simple lit preview (light from the top left) without WebGL.
import {
  buildCoinFace,
  buildPhotoFace,
  type CoinFaceArt,
  type CoinFaceMaps,
} from '../src/scene/coinArt';
import { loadCoinPhotos } from '../src/scene/coinPhoto';

function canvasOf(data: Uint8ClampedArray, size: number, small = false): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  if (small) canvas.className = 'small';
  canvas.getContext('2d')!.putImageData(new ImageData(data, size, size), 0, 0);
  return canvas;
}

function heightImage(maps: CoinFaceMaps): Uint8ClampedArray {
  const out = new Uint8ClampedArray(maps.height.length * 4);
  maps.height.forEach((h, i) => {
    out.fill(h * 255, i * 4, i * 4 + 3);
    out[i * 4 + 3] = 255;
  });
  return out;
}

/** Albedo × (ambient + N·L) plus a specular term that is stronger where smooth. */
function litImage(maps: CoinFaceMaps): Uint8ClampedArray {
  const l = [-0.55, 0.55, 0.63]; // top left, in map space (y = canvas top)
  const len = Math.hypot(l[0]!, l[1]!, l[2]!);
  const [lx, ly, lz] = l.map((v) => v / len) as [number, number, number];
  const hl = Math.hypot(lx, ly, lz + 1);
  const [hx, hy, hz] = [lx / hl, ly / hl, (lz + 1) / hl];
  const out = new Uint8ClampedArray(maps.albedo.length);
  for (let o = 0; o < out.length; o += 4) {
    const nx = (maps.normal[o]! / 255) * 2 - 1;
    const ny = (maps.normal[o + 1]! / 255) * 2 - 1;
    const nz = (maps.normal[o + 2]! / 255) * 2 - 1;
    const ndl = Math.max(0, nx * lx + ny * ly + nz * lz);
    const smooth = 1 - maps.roughness[o]! / 255;
    const spec = Math.pow(Math.max(0, nx * hx + ny * hy + nz * hz), 8 + 60 * smooth) * smooth;
    for (let c = 0; c < 3; c++) out[o + c] = maps.albedo[o + c]! * (0.2 + 0.9 * ndl) + 255 * spec;
    out[o + 3] = 255;
  }
  return out;
}

function figure(label: string, canvas: HTMLCanvasElement): HTMLElement {
  const fig = document.createElement('figure');
  const caption = document.createElement('figcaption');
  caption.textContent = label;
  fig.append(caption, canvas);
  return fig;
}

const faces = document.getElementById('faces')!;
const times: string[] = [];
// the same choice as the app: private photos when this build has them
const photos = await loadCoinPhotos();
for (const face of ['death', 'life'] as CoinFaceArt[]) {
  const t0 = performance.now();
  const maps = photos ? buildPhotoFace(photos[face]) : buildCoinFace(face);
  times.push(`${face}: ${(performance.now() - t0).toFixed(0)} ms`);
  const s = maps.size;
  const lit = litImage(maps);
  const title = document.createElement('h2');
  title.textContent = `${face === 'death' ? 'Death (tails, local -Y)' : 'Life (heads, local +Y)'}, ${s} px`;
  const row = document.createElement('div');
  row.className = 'row';
  row.append(
    figure('Height', canvasOf(heightImage(maps), s)),
    figure('Normal', canvasOf(maps.normal, s)),
    figure('Albedo', canvasOf(maps.albedo, s)),
    figure('Roughness', canvasOf(maps.roughness, s)),
    figure('Lit preview', canvasOf(lit, s)),
    figure('Lit, 105 px (phone size)', canvasOf(lit, s, true)),
  );
  faces.append(title, row);
}
document.getElementById('timing')!.textContent = `Source: ${photos ? 'photo (private)' : 'code'}. Map build time: ${times.join(', ')}`;
