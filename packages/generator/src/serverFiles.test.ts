import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { packageName, PRISMA_VERSION, serverFiles } from './serverFiles.js';

/** The content of the generated file at `path`. */
function contentOf(path: string, projectName = 'Blog'): string {
  const file = serverFiles(projectName).find((f) => f.path === path);
  if (!file) {
    throw new Error(`No generated file at ${path}`);
  }
  return file.content;
}

describe('packageName', () => {
  it.each([
    ['Blog', 'blog'],
    ['My Shop!', 'my-shop'],
    ['  Café   Crème  ', 'cafe-creme'],
    ['API v2', 'api-v2'],
    ['!!!', 'backend'],
    ['', 'backend'],
  ])('turns %j into %j', (projectName, expected) => {
    expect(packageName(projectName)).toBe(expected);
  });

  it('keeps the name within the npm length limit', () => {
    expect(packageName('a'.repeat(300))).toHaveLength(214);
  });
});

describe('serverFiles', () => {
  it('outputs the package, the TypeScript config and the server', () => {
    expect(serverFiles('Blog').map((file) => file.path)).toEqual([
      'package.json',
      'tsconfig.json',
      'src/server.ts',
    ]);
  });

  it('outputs a package.json named after the project, with Express 5', () => {
    const packageJson = JSON.parse(contentOf('package.json', 'My Shop'));

    expect(packageJson.name).toBe('my-shop');
    expect(packageJson.type).toBe('module');
    expect(packageJson.dependencies.express).toMatch(/^\^5\./);
    expect(packageJson.scripts).toEqual({
      build: 'tsc',
      start: 'node dist/server.js',
    });
  });

  it('depends on prisma and @prisma/client at the same pinned version', () => {
    const packageJson = JSON.parse(contentOf('package.json'));

    expect(packageJson.dependencies.prisma).toBe(PRISMA_VERSION);
    expect(packageJson.dependencies['@prisma/client']).toBe(PRISMA_VERSION);
  });

  it('pins the prisma the generator checks the schema with', () => {
    const generatorPackage = JSON.parse(
      readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
    );

    expect(generatorPackage.devDependencies.prisma).toBe(PRISMA_VERSION);
  });

  it('builds the server into the folder the start script runs', () => {
    const tsconfig = JSON.parse(contentOf('tsconfig.json'));

    expect(tsconfig.compilerOptions.rootDir).toBe('src');
    expect(tsconfig.compilerOptions.outDir).toBe('dist');
  });

  it('outputs a server with a health route that listens on PORT', () => {
    const server = contentOf('src/server.ts');

    expect(server).toContain("app.get('/health'");
    expect(server).toContain('process.env.PORT');
  });
});
