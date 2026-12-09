import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: [
      'packages/**/test/**/*.test.ts',
      'apps/**/test/**/*.test.{ts,tsx}',
      'tools/**/test/**/*.test.ts',
    ],
    coverage: {
      provider: 'v8',
      include: ['packages/engine/src/**'],
      thresholds: { lines: 95 },
    },
  },
});
