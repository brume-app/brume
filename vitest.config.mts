import { configDefaults, defineConfig } from 'vitest/config';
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
          // End-to-end tests need Docker: they run with pnpm test:e2e.
          exclude: [...configDefaults.exclude, '**/*.e2e.test.ts'],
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
