import type { RoomView, WireEvent } from '@skull-king/protocol';

export type Cue = 'card' | 'turn' | 'trick' | 'win' | 'over' | 'chat' | 'hurry';

/** Which sound an event deserves, if any. `view` is the room after the event. */
export function cueFor(view: RoomView, e: WireEvent): Cue | null {
  const seat = view.you.seat;
  switch (e.e) {
    case 'cardPlayed':
    case 'cardHidden':
      return 'card';
    case 'trickWon':
      return e.winner !== null && e.winner === seat ? 'win' : 'trick';
    case 'gameOver':
      return 'over';
    case 'chat':
      return e.from === view.you.id ? null : 'chat';
    case 'phaseChanged': {
      const p = e.phase;
      if (seat === null) return null;
      if (p.t === 'bidding' || p.t === 'cannon') return 'turn';
      if (p.t === 'playing') return p.turn === seat ? 'turn' : null;
      if (p.t === 'swap') return p.actor === seat || p.target === seat ? 'turn' : null;
      if ('actor' in p) return p.actor === seat ? 'turn' : null;
      return null;
    }
    default:
      return null;
  }
}

/** Notes as [frequency in Hz, start in s, length in s]. Synthesised, so there are no assets. */
const NOTES: Record<Cue, [number, number, number][]> = {
  card: [[180, 0, 0.06]],
  turn: [
    [660, 0, 0.1],
    [880, 0.11, 0.16],
  ],
  trick: [[330, 0, 0.12]],
  win: [
    [523, 0, 0.1],
    [659, 0.1, 0.1],
    [784, 0.2, 0.2],
  ],
  over: [
    [392, 0, 0.15],
    [523, 0.15, 0.15],
    [659, 0.3, 0.15],
    [784, 0.45, 0.4],
  ],
  chat: [[990, 0, 0.07]],
  hurry: [
    [1047, 0, 0.08],
    [1047, 0.15, 0.08],
    [1047, 0.3, 0.16],
  ],
};

const KEY = 'sk:sound';
export const soundOn = (): boolean => globalThis.localStorage?.getItem(KEY) !== 'off';
const listeners = new Set<() => void>();
export const onSoundChange = (fn: () => void): void => void listeners.add(fn);
export function setSoundOn(on: boolean): void {
  globalThis.localStorage?.setItem(KEY, on ? 'on' : 'off');
  // The Android app's own menu plays music too, and can't read this page's storage.
  (globalThis as { skullKingApp?: { setSound(on: boolean): void } }).skullKingApp?.setSound(on);
  for (const fn of listeners) fn();
}

let audio: AudioContext | null = null;

export function playCue(cue: Cue): void {
  if (!soundOn() || typeof AudioContext === 'undefined') return;
  audio ??= new AudioContext();
  // Browsers keep audio suspended until the page has been clicked or typed in.
  if (audio.state === 'suspended') {
    void audio.resume();
    return;
  }
  for (const [freq, start, length] of NOTES[cue]) {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    const t = audio.currentTime + start;
    osc.type = 'triangle';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.12, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + length);
    osc.connect(gain).connect(audio.destination);
    osc.start(t);
    osc.stop(t + length);
  }
}
