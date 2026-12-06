import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ciFiles } from './ciFiles';
import { dockerFiles } from './dockerFiles';
import { serverFiles } from './serverFiles';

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

/**
 * The actions of a workflow, as `owner/repo` mapped to every
 * `@<sha> # <version>` it is pinned to, one per `uses:` line.
 */
function actions(workflow: string): Map<string, string[]> {
  const pins = new Map<string, string[]>();
  for (const [, name = '', pin = ''] of workflow.matchAll(
    /^\s*-?\s*uses:\s*([^@\s]+)(@.+?)\s*$/gm,
  )) {
    pins.set(name, [...(pins.get(name) ?? []), pin]);
  }
  return pins;
}

/** The content of the generated file at `path`. */
function generatedFile(path: string): string {
  const file = [...dockerFiles(), ...serverFiles('Blog'), ...ciFiles()].find(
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
        'Update the Node image in packages/generator/src/dockerFiles.ts to match the root Dockerfile, then refresh src/__snapshots__/ci.yml with vitest -u',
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

  it('pins the actions of the generated CI to the commits of the repo CI', () => {
    const repoActions = actions(readRepoFile('.github/workflows/ci.yml'));
    const generatedActions = actions(generatedFile('.github/workflows/ci.yml'));

    expect(generatedActions.size).toBeGreaterThan(0);
    // Only the generated actions are checked: the generated CI uses npm and has
    // fewer steps, so it needs only some of the actions of the repo CI
    for (const [name, pins] of generatedActions) {
      expect(
        repoActions.has(name),
        `No ${name} in .github/workflows/ci.yml`,
      ).toBe(true);
      // Every use of the action, in the repo and in the template, has one pin
      expect(
        new Set([...(repoActions.get(name) ?? []), ...pins]),
        `Update ${name} in packages/generator/src/ciFiles.ts to match .github/workflows/ci.yml, then refresh src/__snapshots__/ci.yml with vitest -u`,
      ).toEqual(new Set(pins.slice(0, 1)));
    }
  });
});
