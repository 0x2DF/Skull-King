export * from './messages.ts';
export * from './server-messages.ts';

import { clientMessageSchema, type ClientMessage } from './messages.ts';

/** Parse a raw socket frame. Returns null for anything that is not a valid client message. */
export function parseClientMessage(raw: string): ClientMessage | null {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return null;
  }
  const r = clientMessageSchema.safeParse(json);
  return r.success ? r.data : null;
}
