// Compresses the music in audio/ (not in the repo) into the MP3s the game plays. Needs ffmpeg on
// the PATH. The output is not in the repo either; without it the game is simply quiet.
// Usage: pnpm --filter @skull-king/assets audio
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = (path: string) => fileURLToPath(new URL(`../../../${path}`, import.meta.url));

/** Output name (see apps/web/src/music.ts) by source file name. */
const TRACKS: Record<string, string> = {
  intro: 'Mago De Oz - La isla de las 7 Calaveras (Intro)',
  'al-abordaje': 'Mago De Oz - Al Abordaje',
  'el-aplauso-herido': 'Mago De Oz - El aplauso herido',
  'guerra-y-paz': 'Mago De Oz - Guerra y paz',
  'la-dama-del-mar': 'Mago De Oz - La Dama del Mar',
  'nunca-te-fallare': 'Mago De Oz - Nunca te fallaré',
  'tu-madre-es-una-cabra': 'Mago De Oz - Tu madre es una cabra',
};

mkdirSync(root('apps/web/public/audio'), { recursive: true });

for (const [name, source] of Object.entries(TRACKS)) {
  execFileSync('ffmpeg', [
    ...['-v', 'error', '-y', '-i', root(`audio/${source}.flac`)],
    // Audio only (no cover art), at about 130 kbit/s.
    ...['-vn', '-codec:a', 'libmp3lame', '-q:a', '5'],
    root(`apps/web/public/audio/${name}.mp3`),
  ]);
  console.log(`wrote audio/${name}.mp3`);
}
