import { defineConfig } from 'vitest/config';

/**
 * End-to-end tests (`*.e2e.test.ts`). They build and start Docker stacks, so
 * they run apart from `pnpm test`, with `pnpm test:e2e`.
 */
export default defineConfig({
  test: {
    name: 'e2e',
    include: ['packages/*/src/**/*.e2e.test.ts'],
    // Building the image installs the npm dependencies of the export.
    hookTimeout: 600_000,
    testTimeout: 60_000,
  },
});
