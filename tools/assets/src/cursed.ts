// Turns the Cursed Seas paintings into card pictures. They come in slightly different shapes, so
// each is cropped to its torn border and set in the same margins as the rest of the deck.
// Usage: pnpm --filter @skull-king/assets cursed
// Sources: docs/raw-assets/cursed-seas/<card id>-<name>.jpg (kept out of the repo).
import { readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const SRC = fileURLToPath(new URL('../../../docs/raw-assets/cursed-seas/', import.meta.url));
const OUT = fileURLToPath(new URL('../../../apps/web/public/cards/', import.meta.url));
const WIDTH = 300;
const HEIGHT = 430;
const BORDER_WIDTH = 284;
/** The border's height follows the painting's shape, within what still looks like this deck. */
const BORDER_HEIGHT = [400, 412] as const;
const PAPER = '#f4f3f0';

/** First and last index where enough of the line is painted, not paper. */
function span(painted: number[], length: number): [number, number] {
  const on = (n: number) => n > length * 0.4;
  return [painted.findIndex(on), painted.findLastIndex(on)];
}

const files = (await readdir(SRC)).filter((f) => /^\d+-.*\.jpg$/.test(f));
await Promise.all(
  files.map(async (file) => {
    const { data, info } = await sharp(SRC + file)
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const { width, height, channels } = info;
    const cols = Array<number>(width).fill(0);
    const rows = Array<number>(height).fill(0);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * channels;
        const rgb = [data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0];
        const max = Math.max(...rgb);
        // Paper is bright and nearly colourless; every border is darker or more colourful.
        if (max > 205 && max - Math.min(...rgb) < 40) continue;
        cols[x] = (cols[x] ?? 0) + 1;
        rows[y] = (rows[y] ?? 0) + 1;
      }
    }
    const [x0, x1] = span(cols, height);
    const [y0, y1] = span(rows, width);
    const w = x1 - x0 + 1;
    const h = y1 - y0 + 1;
    const [low, high] = BORDER_HEIGHT;
    const tall = Math.min(high, Math.max(low, Math.round((BORDER_WIDTH * h) / w)));
    // The margins in the painting's own pixels, so the medallions keep what sticks out.
    const mx = Math.round((((WIDTH - BORDER_WIDTH) / 2) * w) / BORDER_WIDTH);
    const my = Math.round((((HEIGHT - tall) / 2) * h) / tall);
    const padded = await sharp(SRC + file)
      .extend({ top: my, bottom: my, left: mx, right: mx, background: PAPER })
      .toBuffer();
    await sharp(padded)
      .extract({ left: x0, top: y0, width: w + 2 * mx, height: h + 2 * my })
      .resize(WIDTH, HEIGHT, { fit: 'fill' })
      .webp({ quality: 80 })
      .toFile(`${OUT}${parseInt(file, 10)}.webp`);
    const stretch = ((tall / h / (BORDER_WIDTH / w) - 1) * 100).toFixed(1);
    console.log(`${file}: border ${w}×${h}, stretched ${stretch}%`);
  }),
);
