import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const file = (path: string) => fileURLToPath(new URL(path, import.meta.url));

// The single-player page bundled into the Android app. The LAN build (vite.config.ts) has none
// of it. `pnpm dev:solo` serves it at /solo.html for trying it in a desktop browser.
export default defineConfig({
  plugins: [react()],
  resolve: { alias: { 'node:crypto': file('./src/solo/node-crypto.ts') } },
  build: {
    outDir: 'dist-solo',
    emptyOutDir: true,
    rollupOptions: { input: file('./solo.html') },
  },
});
