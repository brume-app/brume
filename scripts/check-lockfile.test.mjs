import { readFileSync } from 'node:fs';
import { URL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { findLockfileIssues } from './check-lockfile.mjs';

const INTEGRITY =
  'sha512-ZK+b5BoYJeuJ9Na7u+8hUAnDxAhYi2hz2aqKfHyhB9Vgu4a2y6gR1GJXFmWQTMeYw6BHvlHkuyEtFc4qbvnWuw==';

/**
 * Builds a small lockfile with one workspace importer and one package.
 *
 * @param {{ version?: string, resolution?: string }} entry Lines to change.
 * @returns {string} The lockfile content.
 */
function lockfile({
  version = '1.0.0',
  resolution = `resolution: {integrity: ${INTEGRITY}}`,
} = {}) {
  return [
    "lockfileVersion: '9.0'",
    '',
    'importers:',
    '',
    '  apps/api:',
    '    dependencies:',
    '      pkg:',
    '        specifier: ^1.0.0',
    `        version: ${version}`,
    '      shared:',
    '        specifier: workspace:*',
    '        version: link:../../packages/shared',
    '',
    'packages:',
    '',
    '  pkg@1.0.0:',
    `    ${resolution}`,
    '',
  ].join('\n');
}

describe('findLockfileIssues', () => {
  it('accepts registry packages and workspace links', () => {
    expect(findLockfileIssues(lockfile())).toEqual([]);
  });

  it('accepts the lockfile of the repository', () => {
    const content = readFileSync(
      new URL('../pnpm-lock.yaml', import.meta.url),
      'utf8',
    );
    expect(findLockfileIssues(content)).toEqual([]);
  });

  it.each([
    [
      'a tarball URL',
      `resolution: {integrity: ${INTEGRITY}, tarball: https://evil.example/pkg.tgz}`,
    ],
    [
      'a tarball without integrity',
      'resolution: {tarball: https://evil.example/pkg.tgz}',
    ],
    [
      'a git repository',
      'resolution: {commit: 0123abc, repo: https://github.com/evil/pkg, type: git}',
    ],
    ['a local directory', 'resolution: {directory: ../pkg, type: directory}'],
    ['a block-style resolution', 'resolution:'],
  ])('rejects %s', (_, resolution) => {
    expect(findLockfileIssues(lockfile({ resolution }))).toEqual([
      { line: 17, message: 'resolution outside the npm registry' },
    ]);
  });

  it.each([
    'file:../pkg.tgz',
    'https://evil.example/pkg.tgz',
    'git+ssh://git@github.com/evil/pkg.git',
    'github:evil/pkg',
  ])('rejects the version %s', (version) => {
    expect(findLockfileIssues(lockfile({ version }))).toEqual([
      { line: 9, message: `version outside the npm registry: ${version}` },
    ]);
  });

  it('rejects a link outside the repository', () => {
    const version = 'link:../../../outside';
    expect(findLockfileIssues(lockfile({ version }))).toEqual([
      { line: 9, message: `link outside the repository: ${version}` },
    ]);
  });

  it('rejects an absolute link', () => {
    const version = 'link:/etc/pkg';
    expect(findLockfileIssues(lockfile({ version }))).toEqual([
      { line: 9, message: `link outside the repository: ${version}` },
    ]);
  });
});
