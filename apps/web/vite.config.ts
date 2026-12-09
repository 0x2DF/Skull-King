import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// In dev, the Fastify server (pnpm --filter @skull-king/server start, INSECURE_COOKIES=1) runs on :3000.
export default defineConfig({
  plugins: [react()],
  server: {
    host: true, // reachable from other devices on the LAN, e.g. a phone
    proxy: {
      '/api': 'http://localhost:3000',
      '/ws': { target: 'ws://localhost:3000', ws: true },
    },
  },
});
