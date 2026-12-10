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

// Two ways to stop. SIGTERM (deployments) drains: no new rooms, running games finish first.
// Ctrl+C or a closed terminal means "now": the terminal returns whether or not we are done, so
// waiting would leave an orphan holding the port. With a database, unfinished games are
// recovered from the action log on the next start; without one they are lost.
const CLOSE_LIMIT_MS = 5000;
let draining = false;
let closing = false;
const stop = async () => {
  if (closing) return;
  closing = true;
  // Never hang on a socket or a database that will not let go.
  setTimeout(() => process.exit(1), CLOSE_LIMIT_MS).unref();
  await server.close();
  await conn?.close();
  process.exit(0);
};
process.on('SIGTERM', () => {
  if (draining) return void stop(); // asked twice
  draining = true;
  log.info({ signal: 'SIGTERM' }, 'shutting down once running games finish');
  void server.drain().then(stop);
});
for (const signal of ['SIGINT', 'SIGBREAK', 'SIGHUP'] as const) {
  process.on(signal, () => {
    log.info({ signal }, 'shutting down');
    void stop();
  });
}
