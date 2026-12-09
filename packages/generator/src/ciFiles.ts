import { NODE_VERSION } from './dockerFiles';
import type { GeneratedFile } from './types';

/**
 * Pinned commits of the GitHub Actions the generated CI uses, with their
 * version. They must match the ones in `.github/workflows/ci.yml` of this
 * repo, which Dependabot keeps up to date.
 */
const CHECKOUT_ACTION =
  'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1';
const SETUP_NODE_ACTION =
  'actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1 # v7.1.0';

const CI_WORKFLOW = `# Checks every pull request and every push to main.
name: CI

on:
  pull_request:
  push:
    branches: [main]

# A new push cancels the run of the previous one on a pull request. Each push to
# main has its own group, so every commit of main gets a result.
concurrency:
  group: ci-\${{ github.event_name == 'pull_request' && github.ref || github.run_id }}
  cancel-in-progress: \${{ github.event_name == 'pull_request' }}

permissions:
  contents: read

jobs:
  build:
    name: Build
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - uses: ${CHECKOUT_ACTION}
        with:
          persist-credentials: false
      - uses: ${SETUP_NODE_ACTION}
        with:
          node-version: '${NODE_VERSION}'
      - run: npm install
      # Checks the Prisma schema and generates the Prisma client
      - run: npx prisma generate
      # Compiles TypeScript, which also checks the types
      - run: npm run build

  docker:
    name: Docker
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - uses: ${CHECKOUT_ACTION}
        with:
          persist-credentials: false
      # Builds the image, starts PostgreSQL and the server, and waits until both are healthy
      - run: docker compose up --build --wait
      - run: curl --fail --silent --show-error http://127.0.0.1:3000/health
      - name: Show the logs
        if: failure()
        run: docker compose logs
      - name: Stop the stack
        if: always()
        run: docker compose down --volumes
`;

/**
 * Generates the GitHub Actions workflow of the backend.
 *
 * @remarks
 * On every pull request and every push to `main`, the `Build` job installs
 * the dependencies, generates the Prisma client and compiles the code. In
 * parallel, the `Docker` job starts the stack with `docker compose up --build --wait`
 * and checks that `GET /health` answers. It uses `npm install`, not `npm ci`,
 * because the project has no lockfile.
 *
 * @returns `.github/workflows/ci.yml`.
 */
export function ciFiles(): GeneratedFile[] {
  return [{ path: '.github/workflows/ci.yml', content: CI_WORKFLOW }];
}
