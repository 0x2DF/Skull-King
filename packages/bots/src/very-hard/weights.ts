import { readWeights } from './net.ts';

let weights: Float32Array | null = null;

/**
 * Give the Very hard bot its `.bot` file. A browser must call this before the bot's first move;
 * under Node it reads the file itself.
 */
export function loadVeryHard(file: ArrayBuffer): void {
  weights = readWeights(file);
}

export function veryHardWeights(): Float32Array {
  if (!weights) {
    const fs = globalThis.process?.getBuiltinModule?.('node:fs');
    if (!fs) throw new Error('the Very hard bot has no weights: call loadVeryHard first');
    const bytes = fs.readFileSync(new URL('../../weights/very-hard.bot', import.meta.url));
    loadVeryHard(new Uint8Array(bytes).buffer);
  }
  return weights as unknown as Float32Array;
}
