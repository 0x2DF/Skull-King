// Resizes the reference project's card scans (~1 MB PNG each) to small WebP files.
// Usage: pnpm --filter @skull-king/assets build -- <source deck dir> [<out dir>]
// Source files are named by the Node project's card id (0 = card back).
import { mkdir, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';

const src = process.argv[2] ?? 'D:/Projects/SK/Skull-King/client/src/assets/img/deck';
const out =
  process.argv[3] ??
  new URL('../../../apps/web/public/cards', import.meta.url).pathname.replace(
    /^\/([A-Za-z]:)/,
    '$1',
  );
const WIDTH = 300;
const HEIGHT = 430; // the scans vary slightly in height; normalise so cards line up

await mkdir(out, { recursive: true });
let n = 0;
for (const f of await readdir(src)) {
  if (!f.endsWith('.png')) continue;
  const id = f.replace('.png', '');
  await sharp(join(src, f))
    .resize(WIDTH, HEIGHT, { fit: 'fill' })
    .webp({ quality: 80 })
    .toFile(join(out, `${id}.webp`));
  n++;
}
console.log(`wrote ${n} cards to ${out}`);
