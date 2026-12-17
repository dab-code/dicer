// Photo-based coin faces for a PRIVATE, local-only build. The photos are a
// third party's product photo and must never be committed: the folder
// /private-assets/ is git-ignored.
//
// Files: /private-assets/coin/death.png (skull side) and life.png (tree side).
// Each is square, cropped tight to the coin (rim on the image edges), centred
// and upright. When both files exist at build time, the coin uses them;
// otherwise it uses the code-drawn faces. Vite resolves the glob at build
// time, so with no files there is no request and nothing in dist.

const files = import.meta.glob<string>('/private-assets/coin/{death,life}.png', {
  eager: true,
  query: '?url',
  import: 'default',
});

export interface CoinPhotos {
  death: HTMLImageElement;
  life: HTMLImageElement;
}

const deathUrl = files['/private-assets/coin/death.png'];
const lifeUrl = files['/private-assets/coin/life.png'];

/** True when this build has both private coin photos. */
export const HAS_COIN_PHOTOS = deathUrl !== undefined && lifeUrl !== undefined;

let loading: Promise<CoinPhotos | null> | null = null;

async function decode(url: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = url;
  await img.decode();
  return img;
}

/** Decoded coin photos, or null when the build has none or decoding fails. */
export function loadCoinPhotos(): Promise<CoinPhotos | null> {
  loading ??=
    deathUrl === undefined || lifeUrl === undefined
      ? Promise.resolve(null)
      : Promise.all([decode(deathUrl), decode(lifeUrl)]).then(
          ([death, life]) => ({ death, life }),
          () => null,
        );
  return loading;
}
