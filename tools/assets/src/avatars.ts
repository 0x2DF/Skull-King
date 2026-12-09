// Cuts the players' faces from the character cards. Each is a square that the app shows as a circle.
// Usage: pnpm --filter @skull-king/assets avatars -- [<source deck dir>] [<preview.png>]
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = (path: string) => fileURLToPath(new URL(`../../../${path}`, import.meta.url));
const [src = 'D:/Projects/SK/Skull-King/client/src/assets/img/deck', preview] = process.argv
  .slice(2)
  .filter((a) => a !== '--');
const SIZE = 192;

/** name, card id, then the circle's centre and diameter on a 300 × 430 card. */
const FACES: [string, number, number, number, number][] = [
  ['skull-king', 1, 176, 112, 140],
  ['bendt', 2, 150, 112, 128],
  ['harry', 3, 147, 105, 130],
  ['juanita', 4, 152, 123, 132],
  ['rascal', 5, 180, 109, 134],
  ['rosie', 6, 162, 125, 144],
  ['tigress', 7, 164, 118, 142],
  ['alyra', 8, 160, 132, 134],
  ['sirena', 9, 166, 117, 138],
  ['jolly-roger', 10, 162, 196, 112],
];

const out = root('apps/web/public/avatars');
await mkdir(out, { recursive: true });

for (const [name, card, cx, cy, d] of FACES) {
  const file = join(src, `${card}.png`);
  const { width = 0, height = 0 } = await sharp(file).metadata();
  const [sx, sy] = [width / 300, height / 430];
  await sharp(file)
    .extract({
      left: Math.round((cx - d / 2) * sx),
      top: Math.round((cy - d / 2) * sy),
      width: Math.round(d * sx),
      height: Math.round(d * sy),
    })
    .resize(SIZE, SIZE, { fit: 'fill' })
    .webp({ quality: 85 })
    .toFile(join(out, `${name}.webp`));
}
console.log(`wrote ${FACES.length} faces to ${out}`);

// A sheet for looking them over: large, then at the sizes the app would use.
if (preview) {
  const circle = async (name: string, size: number) =>
    sharp(join(out, `${name}.webp`))
      .resize(size, size)
      .composite([
        {
          input: Buffer.from(
            `<svg width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}"/></svg>`,
          ),
          blend: 'dest-in',
        },
        {
          input: Buffer.from(
            `<svg width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2 - size / 48}" fill="none" stroke="#d9a93f" stroke-width="${size / 24}"/></svg>`,
          ),
        },
      ])
      .png()
      .toBuffer();
  const CELL = 220;
  const layers: sharp.OverlayOptions[] = [];
  for (const [i, [name]] of FACES.entries()) {
    const left = (i % 5) * CELL;
    const top = Math.floor(i / 5) * 320;
    layers.push({ input: await circle(name, 192), left: left + 14, top: top + 14 });
    layers.push({
      input: Buffer.from(
        `<svg width="${CELL}" height="34"><text x="110" y="24" text-anchor="middle" font-family="Arial" font-size="20" fill="#fff">${i + 1}. ${name}</text></svg>`,
      ),
      left,
      top: top + 210,
    });
    layers.push({ input: await circle(name, 48), left: left + 62, top: top + 252 });
    layers.push({ input: await circle(name, 28), left: left + 130, top: top + 262 });
  }
  await sharp({ create: { width: CELL * 5, height: 640, channels: 4, background: '#12202e' } })
    .composite(layers)
    .png()
    .toFile(preview);
  console.log(`wrote preview to ${preview}`);
}
