import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { dockerFiles } from './dockerFiles.js';
import { serverFiles } from './serverFiles.js';

/** The root of the repo, from this file. */
const REPO_ROOT = new URL('../../../', import.meta.url);

/** The content of a repo file, from the repo root. */
function readRepoFile(path: string): string {
  return readFileSync(new URL(path, REPO_ROOT), 'utf8');
}

/** The images of the `FROM` lines of a Dockerfile, without flags or stage names. */
function baseImages(dockerfile: string): string[] {
  return [...dockerfile.matchAll(/^\s*FROM\s+(?:--\S+\s+)*(\S+)/gim)].map(
    ([, image = '']) => image,
  );
}

/** The content of the generated file at `path`. */
function generatedFile(path: string): string {
  const file = [...dockerFiles(), ...serverFiles('Blog')].find(
    (f) => f.path === path,
  );
  if (!file) {
    throw new Error(`No generated file at ${path}`);
  }
  return file.content;
}

/** The devDependencies of a package.json content. */
function devDependencies(packageJson: string): Record<string, string> {
  return (
    (JSON.parse(packageJson) as { devDependencies?: Record<string, string> })
      .devDependencies ?? {}
  );
}

// Dependabot cannot see the versions inside template strings: these tests fail
// when it bumps a repo version and the template keeps the old one.
describe('template versions', () => {
  it('uses the Node image of the root Dockerfile in the generated Dockerfile', () => {
    const repoImage = baseImages(readRepoFile('Dockerfile')).find((image) =>
      image.startsWith('node:'),
    );
    const generatedImages = baseImages(generatedFile('Dockerfile'));

    expect(repoImage, 'No node: image in the root Dockerfile').toBeDefined();
    expect(generatedImages.length).toBeGreaterThan(0);
    for (const image of generatedImages) {
      expect(
        image,
        'Update the Node image in packages/generator/src/dockerFiles.ts to match the root Dockerfile',
      ).toBe(repoImage);
    }
  });

  it.each([
    ['typescript', 'package.json'],
    ['@types/node', 'apps/api/package.json'],
    ['@types/node', 'packages/generator/package.json'],
  ])(
    'uses the %s version of %s in the generated package.json',
    (name, repoPackageJson) => {
      const repoVersion = devDependencies(readRepoFile(repoPackageJson))[name];
      const generatedVersion = devDependencies(generatedFile('package.json'))[
        name
      ];

      expect(
        repoVersion,
        `No ${name} in the devDependencies of ${repoPackageJson}`,
      ).toBeDefined();
      expect(
        generatedVersion,
        `Update ${name} in packages/generator/src/serverFiles.ts to match ${repoPackageJson}`,
      ).toBe(repoVersion);
    },
  );
});
