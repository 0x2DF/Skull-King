/**
 * Give the Very hard bot new weights:
 *
 *   pnpm very-hard:update <path to latest.bot> [--trainer <train executable>]
 *
 * Copies the file into the package, then has the trainer play some games with it and records them
 * for `test/very-hard.test.ts`, which holds the game's bot to the same moves. The trainer is
 * looked for in the worktree that has `bot-training` checked out.
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readWeights } from '../src/very-hard/net.ts';

const GAMES = 24;

const file = (path: string) => fileURLToPath(new URL(path, import.meta.url));

function findTrainer(): string | null {
  const list = execFileSync('git', ['worktree', 'list', '--porcelain'], { encoding: 'utf8' });
  const tree = list.split('\n\n').find((t) => /^branch refs\/heads\/bot-training$/m.test(t));
  const root = tree && /^worktree (.+)$/m.exec(tree)?.[1];
  if (!root) return null;
  const exe = process.platform === 'win32' ? 'train.exe' : 'train';
  const path = resolve(root, 'tools/train/target/release', exe);
  return existsSync(path) ? path : null;
}

const args = process.argv.slice(2).filter((a) => a !== '--');
const at = args.indexOf('--trainer');
const trainer = at < 0 ? findTrainer() : (args.splice(at, 2)[1] ?? null);
const [source] = args;
if (!source) throw new Error('usage: pnpm very-hard:update <latest.bot> [--trainer <exe>]');

// pnpm runs this from the package's folder: paths are meant from where the command was typed.
const from = process.env.INIT_CWD ?? process.cwd();
const bot = resolve(from, source);
// Refuses a file of another shape before anything is overwritten.
readWeights(new Uint8Array(readFileSync(bot)).buffer);
if (!trainer) {
  throw new Error(
    'no trainer found to record its moves: build it on bot-training ' +
      '(cargo build --release --manifest-path tools/train/Cargo.toml) or pass --trainer',
  );
}

const weights = file('../weights/very-hard.bot');
copyFileSync(bot, weights);
// A bare name, run from its folder: the trainer writes it into the log without escaping it.
const side = 'net:very-hard.bot';
execFileSync(
  resolve(from, trainer),
  [
    'table',
    '--a',
    side,
    '--b',
    side,
    '--games',
    String(GAMES),
    '--out',
    file('../test/very-hard-games.jsonl'),
  ],
  { stdio: 'inherit', cwd: file('../weights/') },
);
console.log('Weights updated. Now run: pnpm vitest run very-hard');
