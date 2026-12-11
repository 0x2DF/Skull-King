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
    return reply
      .type(TYPES[extname(found).toLowerCase()] ?? 'application/octet-stream')
      .header('cache-control', hashed ? 'public, max-age=31536000, immutable' : 'no-cache')
      .send(createReadStream(found));
  });
}
