// Builds the README banners, the home logo and the favicon from the original art: the box cover
// (docs/art/box-cover.jpg) and the card scans.
// Usage: pnpm --filter @skull-king/assets banners -- [<source deck dir>]
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const deck = process.argv[2] ?? 'D:/Projects/SK/Skull-King/client/src/assets/img/deck';
const root = (path: string) => fileURLToPath(new URL(`../../../${path}`, import.meta.url));
const COVER = root('docs/art/box-cover.jpg');
const card = (id: number) => `${deck}/${id}.png`;
const WIDTH = 1280;
const SERIF = "Georgia, 'Palatino Linotype', serif";

const svg = (w: number, h: number, body: string) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${body}</svg>`);

/** Lettering after the box: gold with a heavy dark outline. */
const gold = (x: number, y: number, size: number, text: string, anchor = 'start') => {
  const attrs = `x="${x}" y="${y}" font-family="${SERIF}" font-weight="700" font-size="${size}" text-anchor="${anchor}" letter-spacing="2"`;
  return `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff1a8"/><stop offset=".55" stop-color="#ffc531"/><stop offset="1" stop-color="#d9791a"/>
    </linearGradient></defs>
    <text ${attrs} fill="#1c0d24" stroke="#1c0d24" stroke-width="${size / 5}" stroke-linejoin="round">${text}</text>
    <text ${attrs} fill="url(#g)">${text}</text>`;
};

const cream = (x: number, y: number, size: number, text: string, extra = '') =>
  `<text x="${x}" y="${y}" font-family="${SERIF}" font-size="${size}" fill="#fbf0d4" stroke="#1c0d24" stroke-width="4" paint-order="stroke" ${extra}>${text}</text>`;

/** An image with rounded corners, a soft shadow and a tilt, ready to composite. */
async function tilted(file: string, height: number, angle: number): Promise<Buffer> {
  const image = await sharp(file).resize({ height }).png().toBuffer();
  const { width = 0 } = await sharp(image).metadata();
  const rounded = await sharp(image)
    .composite([
      {
        input: svg(
          width,
          height,
          `<rect width="${width}" height="${height}" rx="${height / 28}"/>`,
        ),
        blend: 'dest-in',
      },
    ])
    .png()
    .toBuffer();
  const pad = 24;
  const shadow = await sharp(
    svg(
      width + pad * 2,
      height + pad * 2,
      `<rect x="${pad}" y="${pad + 6}" width="${width}" height="${height}" rx="12" fill="#000" opacity=".65"/>`,
    ),
  )
    .blur(9)
    .png()
    .toBuffer();
  const flat = await sharp(shadow)
    .composite([{ input: rounded, left: pad, top: pad }])
    .png()
    .toBuffer();
  return sharp(flat)
    .rotate(angle, { background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();
}

/** Places an image by its centre. */
async function at(input: Buffer, cx: number, cy: number) {
  const { width = 0, height = 0 } = await sharp(input).metadata();
  return { input, left: Math.round(cx - width / 2), top: Math.round(cy - height / 2) };
}

/** A full-width strip cut from a painting, `focus` being how far down to cut (0–1). */
async function strip(
  file: string,
  height: number,
  focus: number,
  blur: number,
  inset = 0,
): Promise<Buffer> {
  const { width = 0, height: h = 0 } = await sharp(file).metadata();
  const inner = await sharp(file)
    .extract({
      left: Math.round(width * inset),
      top: Math.round(h * inset),
      width: Math.round(width * (1 - inset * 2)),
      height: Math.round(h * (1 - inset * 2)),
    })
    .resize({ width: WIDTH })
    .toBuffer();
  const { height: tall = 0 } = await sharp(inner).metadata();
  const cut = sharp(inner).extract({
    left: 0,
    top: Math.round((tall - height) * focus),
    width: WIDTH,
    height,
  });
  return (blur ? cut.blur(blur) : cut).png().toBuffer();
}

const shade = (h: number, stops: [number, number][]) =>
  svg(
    WIDTH,
    h,
    `<defs><linearGradient id="s">${stops
      .map(([o, a]) => `<stop offset="${o}" stop-color="#120a22" stop-opacity="${a}"/>`)
      .join('')}</linearGradient></defs><rect width="${WIDTH}" height="${h}" fill="url(#s)"/>`,
  );

async function save(base: Buffer, layers: sharp.OverlayOptions[], file: string, radius: number) {
  const { height = 0 } = await sharp(base).metadata();
  const flat = await sharp(base).composite(layers).png().toBuffer();
  await sharp(flat)
    .composite([
      {
        input: svg(WIDTH, height, `<rect width="${WIDTH}" height="${height}" rx="${radius}"/>`),
        blend: 'dest-in',
      },
    ])
    .webp({ quality: 86 })
    .toFile(root(file));
  console.log(`wrote ${file}`);
}

async function hero() {
  const H = 480;
  await save(
    await strip(COVER, H, 0.7, 5),
    [
      {
        input: shade(H, [
          [0, 0.55],
          [0.5, 0.72],
          [1, 0.45],
        ]),
      },
      await at(await tilted(COVER, 396, -4), 200, H / 2),
      await at(await tilted(card(6), 270, -14), 935, 262),
      await at(await tilted(card(8), 270, 14), 1131, 262),
      await at(await tilted(card(1), 320, 0), 1033, 232),
      {
        input: svg(
          WIDTH,
          H,
          gold(635, 190, 96, 'SKULL', 'middle') +
            gold(635, 290, 96, 'KING', 'middle') +
            cream(635, 346, 34, 'R E D U X', 'text-anchor="middle" font-weight="700"') +
            cream(
              635,
              400,
              21,
              'Bid your tricks. Mind the Kraken.',
              'text-anchor="middle" font-style="italic"',
            ) +
            cream(635, 430, 21, 'Beware the mermaid.', 'text-anchor="middle" font-style="italic"'),
        ),
      },
    ],
    'docs/banner.webp',
    18,
  );
}

interface Section {
  name: string;
  title: string;
  line: string;
  /** Card whose painting fills the strip. */
  backdrop: number;
  focus: number;
  /** Cards fanned on the right. */
  fan: [number, number, number];
}

const SECTIONS: Section[] = [
  {
    name: 'cards',
    title: 'The Deck',
    line: 'Seventy-four cards, every one of them trouble',
    backdrop: 10,
    focus: 0.42,
    fan: [2, 7, 1],
  },
  {
    name: 'rules',
    title: 'How a Round Goes',
    line: 'Deal, bid, play, and answer for your bid',
    backdrop: 52,
    focus: 0.45,
    fan: [24, 38, 52],
  },
  {
    name: 'play',
    title: 'Set Sail',
    line: 'A table of your own in two commands',
    backdrop: 66,
    focus: 0.62,
    fan: [66, 71, 74],
  },
  {
    name: 'engine',
    title: 'Below Decks',
    line: 'One rules engine for server, browser and bots',
    backdrop: 73,
    focus: 0.4,
    fan: [5, 3, 73],
  },
];

async function section(s: Section) {
  const H = 170;
  const [a, b, c] = s.fan;
  await save(
    await strip(card(s.backdrop), H, s.focus, 1.2, 0.13),
    [
      {
        input: shade(H, [
          [0, 0.95],
          [0.45, 0.7],
          [1, 0.25],
        ]),
      },
      await at(await tilted(card(a), 94, -13), 1030, 90),
      await at(await tilted(card(b), 112, 0), 1115, 84),
      await at(await tilted(card(c), 94, 13), 1200, 90),
      {
        input: svg(
          WIDTH,
          H,
          gold(48, 88, 58, s.title) + cream(50, 134, 22, s.line, 'font-style="italic"'),
        ),
      },
    ],
    `docs/banners/${s.name}.webp`,
    16,
  );
}

await mkdir(root('docs/banners'), { recursive: true });
await hero();
for (const s of SECTIONS) await section(s);

// The app: the box cover on the home screen, the Skull King's face as the tab icon.
await sharp(COVER)
  .resize({ width: 300 })
  .webp({ quality: 84 })
  .toFile(root('apps/web/public/logo.webp'));
await sharp(card(1))
  .extract({ left: 120, top: 130, width: 370, height: 370 })
  .resize(128, 128)
  .png()
  .toFile(root('apps/web/public/favicon.png'));
console.log('wrote logo.webp and favicon.png');
