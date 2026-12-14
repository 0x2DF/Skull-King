import { onSoundChange, soundOn } from './sound.ts';

/**
 * Background music: the intro loops in the menus and the other tracks take turns during a game.
 * The files are made by tools/assets/src/audio.ts and are not in the repo; without them the game
 * is quiet.
 */
export type Scene = 'menu' | 'game' | null;

export const INTRO = '/audio/intro.mp3';
export const QUEUE = [
  'al-abordaje',
  'el-aplauso-herido',
  'guerra-y-paz',
  'la-dama-del-mar',
  'nunca-te-fallare',
  'tu-madre-es-una-cabra',
].map((name) => `/audio/${name}.mp3`);

/** Under the card and turn cues. */
const VOLUME = 0.35;

let player: HTMLAudioElement | null = null;
let scene: Scene = null;
let queue: string[] = [];
let at = 0;
let failures = 0;

function shuffled(tracks: readonly string[]): string[] {
  const out = [...tracks];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** Plays or pauses to match the sound setting and whether the page can be seen. */
function sync(): void {
  if (!player) return;
  if (!scene || !soundOn() || document.hidden) {
    player.pause();
    return;
  }
  // Browsers refuse until the page has been clicked or typed in; `sync` runs again then.
  player.play()?.catch(() => {});
}

function load(src: string): void {
  if (!player) return;
  player.src = src;
  sync();
}

function next(): void {
  if (scene !== 'game') return;
  at = (at + 1) % queue.length;
  load(queue[at]!);
}

function create(): HTMLAudioElement {
  const el = new Audio();
  el.volume = VOLUME;
  el.addEventListener('ended', next);
  el.addEventListener('playing', () => (failures = 0));
  // A missing file: try the rest of the queue once, then give up.
  el.addEventListener('error', () => {
    if (++failures < queue.length) next();
  });
  document.addEventListener('visibilitychange', sync);
  for (const type of ['pointerdown', 'keydown'])
    document.addEventListener(type, () => {
      if (el.paused) sync();
    });
  onSoundChange(sync);
  return el;
}

export function setScene(to: Scene): void {
  if (to === scene || typeof Audio === 'undefined') return;
  scene = to;
  player ??= create();
  failures = 0;
  if (!to) return sync();
  player.loop = to === 'menu';
  if (to === 'menu') return load(INTRO);
  queue = shuffled(QUEUE);
  at = 0;
  load(queue[at]!);
}
