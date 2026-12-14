import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import type { FastifyInstance } from 'fastify';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
};

/**
 * Serve the built web app (`apps/web/dist`) from `root`. Unknown paths get `index.html` so a
 * reload on any client route still loads the app. `/api/*` never falls back.
 */
export function serveWebApp(app: FastifyInstance, root: string): void {
  const base = resolve(root);

  const file = async (path: string) => {
    const full = resolve(join(base, path));
    if (full !== base && !full.startsWith(base + sep)) return null; // escapes the root
    const s = await stat(full).catch(() => null);
    return s?.isFile() ? full : null;
  };

  app.get('/*', async (req, reply) => {
    let path: string;
    try {
      path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    } catch {
      return reply.code(400).send({ error: 'bad path' });
    }
    if (path.startsWith('/api/')) return reply.code(404).send({ error: 'not found' });
    const found = (await file(path)) ?? (await file('index.html'));
    if (!found) return reply.code(404).send({ error: 'not found' });
    // Vite fingerprints everything under /assets, so those can be cached forever.
    const hashed = path.startsWith('/assets/') && found !== join(base, 'index.html');
    const type = TYPES[extname(found).toLowerCase()] ?? 'application/octet-stream';
    reply
      .type(type)
      .header('cache-control', hashed ? 'public, max-age=31536000, immutable' : 'no-cache');
    // Safari only plays audio from a server that answers range requests.
    if (!type.startsWith('audio/')) return reply.send(createReadStream(found));
    const { size } = await stat(found);
    reply.header('accept-ranges', 'bytes');
    const range = byteRange(req.headers.range, size);
    if (!range) return reply.header('content-length', size).send(createReadStream(found));
    const [start, end] = range;
    if (start > end) {
      return reply.code(416).header('content-range', `bytes */${size}`).send();
    }
    return reply
      .code(206)
      .header('content-range', `bytes ${start}-${end}/${size}`)
      .header('content-length', end - start + 1)
      .send(createReadStream(found, { start, end }));
  });
}

/**
 * The first and last byte a `Range` header asks of a file of `size` bytes; null to send it all.
 * A start past the end comes back greater than the end.
 */
function byteRange(header: string | undefined, size: number): [number, number] | null {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header ?? '');
  if (!m || (!m[1] && !m[2])) return null;
  if (!m[1]) return [Math.max(0, size - Number(m[2])), size - 1]; // the last n bytes
  return [Number(m[1]), m[2] ? Math.min(Number(m[2]), size - 1) : size - 1];
}
