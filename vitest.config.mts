import { defineConfig } from 'vitest/config';
import { existsSync } from 'node:fs';

const envFile = new URL('.env', import.meta.url);
if (existsSync(envFile)) process.loadEnvFile(envFile);

export default defineConfig({
  test: {
    projects: [
      'apps/builder',
      {
        test: {
          name: 'node',
          include: [
            'apps/api/src/**/*.test.ts',
            'packages/*/src/**/*.test.ts',
            'scripts/**/*.test.mjs',
          ],
        },
      },
    ],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary'],
      include: [
        'apps/*/src/**/*.{ts,tsx}',
        'packages/*/src/**/*.{ts,tsx}',
        'scripts/**/*.mjs',
      ],
      exclude: ['**/*.test.{ts,tsx,mjs}', 'apps/builder/src/test/**'],
    },
  },
});
