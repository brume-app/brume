import { describe, expect, it } from 'vitest';
import { dockerFiles } from './dockerFiles.js';

/** The content of the generated file at `path`. */
function contentOf(path: string): string {
  const file = dockerFiles().find((f) => f.path === path);
  if (!file) {
    throw new Error(`No generated file at ${path}`);
  }
  return file.content;
}

/** The `KEY=value` lines of an env file, without comments. */
function envValues(content: string): Map<string, string> {
  const entries = content
    .split('\n')
    .filter((line) => line.includes('=') && !line.startsWith('#'))
    .map((line) => {
      const separator = line.indexOf('=');
      return [line.slice(0, separator), line.slice(separator + 1)] as const;
    });
  return new Map(entries);
}

describe('dockerFiles', () => {
  it('outputs the Docker files and the env example', () => {
    expect(dockerFiles().map((file) => file.path)).toEqual([
      'Dockerfile',
      'docker-compose.yml',
      '.env.example',
      '.dockerignore',
      '.gitignore',
    ]);
  });

  it('uses the values of .env.example as the defaults of docker-compose.yml', () => {
    const env = envValues(contentOf('.env.example'));
    const defaults = [
      ...contentOf('docker-compose.yml').matchAll(/\$\{(\w+):-([^}]*)\}/g),
    ];

    expect(defaults.length).toBeGreaterThan(0);
    for (const [, name = '', value] of defaults) {
      expect(env.get(name), name).toBe(value);
    }
  });

  it('gives a DATABASE_URL that matches the PostgreSQL values', () => {
    const env = envValues(contentOf('.env.example'));

    expect(env.get('DATABASE_URL')).toBe(
      `postgresql://${env.get('POSTGRES_USER')}:${env.get('POSTGRES_PASSWORD')}@localhost:${env.get('POSTGRES_PORT')}/${env.get('POSTGRES_DB')}`,
    );
  });

  it('binds every published port to localhost only', () => {
    const ports = [
      ...contentOf('docker-compose.yml').matchAll(/^\s+- '(.+:\d+)'$/gm),
    ].map(([, port]) => port);

    expect(ports).toHaveLength(2);
    for (const port of ports) {
      expect(port).toMatch(/^127\.0\.0\.1:/);
    }
  });

  it('runs the server as a non-root user', () => {
    expect(contentOf('Dockerfile')).toMatch(/^USER node$/m);
  });

  it.each(['.dockerignore', '.gitignore'])(
    'keeps the local .env and dependencies out of %s',
    (path) => {
      expect(contentOf(path).split('\n')).toEqual(
        expect.arrayContaining(['.env', 'node_modules']),
      );
    },
  );

  it.each(['.dockerignore', '.gitignore'])(
    'keeps the Prisma client generated on the host out of %s',
    (path) => {
      expect(contentOf(path).split('\n')).toContain('src/generated');
    },
  );

  it('generates the Prisma client before it compiles the server', () => {
    const dockerfile = contentOf('Dockerfile');

    expect(dockerfile).toContain('COPY tsconfig.json prisma.config.ts ./');
    expect(dockerfile).toContain('COPY prisma ./prisma');
    expect(dockerfile).toContain(
      'RUN npx prisma generate && npm run build && npm prune --omit=dev',
    );
  });

  it('creates the tables before the server starts, and lets node get SIGTERM', () => {
    const runtimeStage =
      contentOf('Dockerfile')
        .split(/^FROM /m)
        .at(-1) ?? '';

    expect(runtimeStage).toContain('COPY package.json prisma.config.ts ./');
    expect(runtimeStage).toContain('COPY prisma ./prisma');
    expect(runtimeStage).toContain(
      'CMD ["sh", "-c", "node_modules/.bin/prisma db push && exec node dist/server.js"]',
    );
  });

  it('forwards SIGTERM to the app and waits for db push before checking its health', () => {
    const app =
      contentOf('docker-compose.yml')
        .split(/^ {2}app:$/m)
        .at(-1) ?? '';

    expect(app).toContain('init: true');
    expect(app).toContain('start_period: 30s');
  });

  it('checks PostgreSQL over TCP, so it is healthy only once it really started', () => {
    expect(contentOf('docker-compose.yml')).toContain(
      'pg_isready -h 127.0.0.1',
    );
  });
});
