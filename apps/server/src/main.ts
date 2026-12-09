import { pino } from 'pino';
import { connectPostgres } from './db/connect.ts';
import { PgGameStore } from './db/store.ts';
import { buildServer } from './server.ts';

const log = pino({ level: process.env.LOG_LEVEL ?? 'info' });
const port = Number(process.env.PORT ?? 3000);

const conn = process.env.DATABASE_URL ? await connectPostgres(process.env.DATABASE_URL) : null;
if (!conn) log.warn('DATABASE_URL not set: games and sessions live in memory only');

const server = buildServer({
  log: log as never,
  secureCookies: process.env.INSECURE_COOKIES !== '1',
  ...(conn && { store: new PgGameStore(conn.db) }),
  ...(process.env.ALLOWED_ORIGINS && { allowedOrigins: process.env.ALLOWED_ORIGINS.split(',') }),
  ...(process.env.METRICS_TOKEN && { metricsToken: process.env.METRICS_TOKEN }),
});
await server.init();
await server.listen(port, process.env.HOST ?? '0.0.0.0');
log.info({ port }, 'skull-king server listening');

// SIGTERM: stop taking new rooms, let running games finish, then exit. A hard stop (SIGINT
// twice, or a crash) is also safe: unfinished games are recovered from the action log.
let stopping = false;
const shutdown = async (signal: string) => {
  if (stopping) process.exit(1);
  stopping = true;
  log.info({ signal }, 'shutting down');
  await server.drain();
  await server.close();
  await conn?.close();
  process.exit(0);
};
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
