import { useSyncExternalStore } from 'react';

export const LEAD_THEMES = [
  { key: 'gold', name: 'Gold crown' },
  { key: 'red', name: 'Cool red' },
  { key: 'rainbow', name: 'Rainbow glow' },
  { key: 'aurora', name: 'Rainbow light' },
  { key: 'sparks', name: 'Sparks' },
] as const;

export type LeadTheme = (typeof LEAD_THEMES)[number]['key'];

const KEY = 'sk:leadTheme';
const listeners = new Set<() => void>();

export const leadTheme = (): LeadTheme => {
  const saved = globalThis.localStorage?.getItem(KEY);
  return LEAD_THEMES.find((t) => t.key === saved)?.key ?? 'gold';
};

export function setLeadTheme(theme: LeadTheme): void {
  globalThis.localStorage?.setItem(KEY, theme);
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** The look of the card that is winning the trick, remembered on this device. */
export const useLeadTheme = (): LeadTheme => useSyncExternalStore(subscribe, leadTheme);
