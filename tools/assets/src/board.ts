// Cuts the game board backdrops from the box cover (docs/art/box-cover.jpg), leaving out the
// title and the publisher's mark.
// Usage: pnpm --filter @skull-king/assets board
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = (path: string) => fileURLToPath(new URL(`../../../${path}`, import.meta.url));
const COVER = root('docs/art/box-cover.jpg');

await mkdir(root('apps/web/public/board'), { recursive: true });

/** Cuts a part of the cover, given as fractions of its size, and enlarges it. */
async function cut(
  name: string,
  [x, y, w, h]: [number, number, number, number],
  width: number,
  blur: number,
) {
  const { width: W = 0, height: H = 0 } = await sharp(COVER).metadata();
  const piece = await sharp(COVER)
    .extract({
      left: Math.round(W * x),
      top: Math.round(H * y),
      width: Math.round(W * w),
      height: Math.round(H * h),
    })
    .resize({ width, kernel: 'lanczos3' })
    .png()
    .toBuffer();
  await sharp(piece)
    .blur(blur)
    .webp({ quality: 80 })
    .toFile(root(`apps/web/public/board/${name}.webp`));
  console.log(`wrote board/${name}.webp`);
}

// The ship in the kraken's arms, behind everything.
await cut('storm', [0, 0.36, 1, 0.5], 1600, 2.2);
// Open water, for the surface of the table.
await cut('sea', [0, 0.69, 1, 0.17], 1200, 3);
