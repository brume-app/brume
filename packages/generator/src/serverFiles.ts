import type { GeneratedFile } from './types.js';

/** Package name used when the project name has no letter or digit. */
const DEFAULT_PACKAGE_NAME = 'backend';

/** Maximum length of an npm package name. */
const MAX_PACKAGE_NAME_LENGTH = 214;

/**
 * Version of `prisma` and `@prisma/client`, pinned together as in `apps/api`.
 * It must match the `prisma` the generator checks the schema with.
 */
export const PRISMA_VERSION = '7.10.1';

const TSCONFIG = `{
  "compilerOptions": {
    "target": "ES2024",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "rootDir": "src",
    "outDir": "dist",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true
  },
  "include": ["src"]
}
`;

const SERVER = `import express from 'express';

const app = express();
const port = Number(process.env.PORT) || 3000;

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

const server = app.listen(port, (error) => {
  if (error) {
    throw error;
  }
  console.log(\`Server listening on port \${port}\`);
});

// docker compose stop sends SIGTERM: finish the requests in progress, then exit
process.on('SIGTERM', () => {
  server.close();
});
`;

/**
 * Turns a project name into a valid npm package name.
 *
 * @example
 * `packageName('My Shop!')` returns `'my-shop'`.
 *
 * @remarks
 * Accents are removed from Latin letters. Other characters (`ß`, Cyrillic,
 * CJK...) become dashes, so a name with no Latin letter or digit gives
 * `backend`.
 *
 * @param projectName - The name of the project, as written by the user.
 * @returns A lowercase name made of letters, digits and dashes, or `backend`
 * when nothing is left.
 */
export function packageName(projectName: string): string {
  const name = projectName
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, MAX_PACKAGE_NAME_LENGTH)
    .replace(/^-+|-+$/g, '');
  return name || DEFAULT_PACKAGE_NAME;
}

/**
 * Generates the files of a minimal Express 5 server.
 *
 * @remarks
 * The server answers `GET /health` with `{ "status": "ok" }` and listens on
 * `PORT` (3000 when it is missing or not a number), and stops cleanly on
 * `SIGTERM`. The routes of the project come with #115. `prisma` is a
 * dependency, not a dev dependency, because the container runs
 * `prisma db push` when it starts.
 *
 * @param projectName - The name of the project, used for the package name.
 * @returns `package.json`, `tsconfig.json` and `src/server.ts`.
 */
export function serverFiles(projectName: string): GeneratedFile[] {
  const packageJson = {
    name: packageName(projectName),
    version: '0.1.0',
    private: true,
    type: 'module',
    scripts: {
      build: 'tsc',
      start: 'node dist/server.js',
    },
    dependencies: {
      '@prisma/client': PRISMA_VERSION,
      express: '^5.3.0',
      prisma: PRISMA_VERSION,
    },
    devDependencies: {
      '@types/express': '^5.0.6',
      '@types/node': '^26.6.11',
      typescript: '~6.0.3',
    },
  };

  return [
    {
      path: 'package.json',
      content: `${JSON.stringify(packageJson, null, 2)}\n`,
    },
    { path: 'tsconfig.json', content: TSCONFIG },
    { path: 'src/server.ts', content: SERVER },
  ];
}
