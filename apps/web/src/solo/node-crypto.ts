/** What the server's Room takes from `node:crypto`, on Web Crypto (see vite.solo.config.ts). */
export function randomBytes(size: number): { toString(encoding: 'hex'): string } {
  const bytes = crypto.getRandomValues(new Uint8Array(size));
  return { toString: () => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('') };
}

/** A whole number from 0 up to, not including, `max`. Only used to pick bot and player faces. */
export const randomInt = (max: number): number =>
  crypto.getRandomValues(new Uint32Array(1))[0]! % max;

export const randomUUID = (): string => crypto.randomUUID();
