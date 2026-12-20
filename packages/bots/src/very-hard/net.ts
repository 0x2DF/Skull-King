import {
  CHOICES,
  FACTS,
  FIRST,
  INPUTS,
  OUTPUTS,
  SECOND,
  STANDINGS_BYTES,
  UNITS,
} from './layout.ts';

/** Where each group of weights starts, in 32-bit floats from the start of the file. */
const W1 = 0;
const B1 = W1 + INPUTS * FIRST;
const W2 = B1 + FIRST;
const B2 = W2 + FIRST * SECOND;
const W3 = B2 + SECOND;
const B3 = W3 + OUTPUTS * SECOND;
const HEAD_POSITION = B3 + OUTPUTS;
const HEAD_CHOICE = HEAD_POSITION + SECOND * UNITS;
const HEAD_FACTS = HEAD_CHOICE + CHOICES * UNITS;
const HEAD_BIAS = HEAD_FACTS + FACTS * UNITS;
const HEAD_OUT = HEAD_BIAS + UNITS;
/** The head has two outputs; only the first, the chance of winning, chooses. */
const WEIGHTS = HEAD_OUT + 2 * UNITS;

export const BOT_BYTES = 4 * WEIGHTS + STANDINGS_BYTES;

/** A move as the network sees it: its output, and the facts of it. */
export interface Rated {
  output: number;
  facts: Float32Array;
}

/** The weights of a `.bot` file written by the trainer (little-endian floats). */
export function readWeights(file: ArrayBuffer): Float32Array {
  if (file.byteLength !== BOT_BYTES) {
    throw new Error(
      `the Very hard bot's file is ${file.byteLength} bytes, not ${BOT_BYTES}: ` +
        "it is cut short, or the trainer's network has changed shape",
    );
  }
  return new Float32Array(file, 0, WEIGHTS);
}

/** `to += x * w[at..at + to.length]`. */
function add(to: Float32Array, x: number, w: Float32Array, at: number): void {
  for (let j = 0; j < to.length; j++) to[j] = (to[j] as number) + x * (w[at + j] as number);
}

function relu(x: Float32Array): void {
  for (let j = 0; j < x.length; j++) if ((x[j] as number) < 0) x[j] = 0;
}

function dot(a: Float32Array, w: Float32Array, at: number): number {
  let sum = 0;
  for (let j = 0; j < a.length; j++) sum += (a[j] as number) * (w[at + j] as number);
  return sum;
}

/**
 * How much each move changes the chance of winning, as the network judges it. `inputs` are those
 * that are not 0.
 */
export function rate(
  w: Float32Array,
  inputs: readonly (readonly [number, number])[],
  moves: readonly Rated[],
): number[] {
  const first = w.slice(B1, B1 + FIRST);
  for (const [i, x] of inputs) add(first, x, w, W1 + i * FIRST);
  relu(first);
  const second = w.slice(B2, B2 + SECOND);
  first.forEach((x, i) => {
    if (x > 0) add(second, x, w, W2 + i * SECOND);
  });
  relu(second);
  const base = w.slice(HEAD_BIAS, HEAD_BIAS + UNITS);
  second.forEach((x, i) => {
    if (x > 0) add(base, x, w, HEAD_POSITION + i * UNITS);
  });
  const units = new Float32Array(UNITS);
  return moves.map(({ output, facts }) => {
    units.set(base);
    add(units, 1, w, HEAD_CHOICE + output * UNITS);
    facts.forEach((x, i) => {
      if (x !== 0) add(units, x, w, HEAD_FACTS + i * UNITS);
    });
    relu(units);
    return (
      dot(units, w, HEAD_OUT) + (w[B3 + output] as number) + dot(second, w, W3 + output * SECOND)
    );
  });
}
