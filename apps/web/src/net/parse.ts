import type { ServerMessage } from '@skull-king/protocol';

/** Light structural check on a server frame (the server is trusted, but versions can drift). */
export function parseServerMessage(raw: string): ServerMessage | null {
  try {
    const m = JSON.parse(raw) as ServerMessage;
    if (m && m.v === 1 && typeof m.type === 'string' && m.payload !== undefined) return m;
  } catch {
    // fall through
  }
  return null;
}
