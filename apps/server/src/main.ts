import { buildServer } from './server.ts';

const port = Number(process.env.PORT ?? 3000);
const server = buildServer({
  secureCookies: process.env.INSECURE_COOKIES !== '1',
  ...(process.env.ALLOWED_ORIGINS && { allowedOrigins: process.env.ALLOWED_ORIGINS.split(',') }),
});
await server.listen(port, process.env.HOST ?? '0.0.0.0');
console.log(`skull-king server listening on :${port}`);
