import { readFileSync } from 'node:fs';
import { URL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { findLockfileIssues } from './check-lockfile.mjs';

const INTEGRITY =
  'sha512-ZK+b5BoYJeuJ9Na7u+8hUAnDxAhYi2hz2aqKfHyhB9Vgu4a2y6gR1GJXFmWQTMeYw6BHvlHkuyEtFc4qbvnWuw==';

/**
 * Builds a small lockfile with one workspace importer and one package.
 *
 * @param {{ version?: string, resolution?: string, snapshot?: string }} lines
 *   Lines to change.
 * @returns {string} The lockfile content.
 */
function lockfile({
  version = 'version: 1.0.0',
  resolution = `resolution: {integrity: ${INTEGRITY}}`,
  snapshot = 'pkg@1.0.0: {}',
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
    `        ${version}`,
    '      shared:',
    '        specifier: workspace:*',
    '        version: link:../../packages/shared',
    '    dependenciesMeta:',
    '      shared:',
    '        injected: true',
    '',
    'packages:',
    '',
    '  pkg@1.0.0:',
    `    ${resolution}`,
    '',
    'snapshots:',
    '',
    `  ${snapshot}`,
    '',
  ].join('\n');
}

const PKG_VERSION = 'importers.apps/api.dependencies.pkg';
const PKG_RESOLUTION = 'packages.pkg@1.0.0.resolution';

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

  it('accepts CRLF line endings', () => {
    expect(findLockfileIssues(lockfile().replaceAll('\n', '\r\n'))).toEqual([]);
  });

  it('accepts a sha1 integrity', () => {
    const resolution =
      'resolution: {integrity: sha1-2jmmMbfyzbrUwNHB0ZmtLgbDtC0=}';
    expect(findLockfileIssues(lockfile({ resolution }))).toEqual([]);
  });

  it('accepts aliases and peer suffixes', () => {
    const version = 'version: string-width@4.2.3(react@19.0.0)';
    expect(findLockfileIssues(lockfile({ version }))).toEqual([]);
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
    ['a quoted key', "'resolution': {tarball: https://evil.example/pkg.tgz}"],
    [
      'an escaped key',
      'resolution: {"\\x74arball": https://evil.example/pkg.tgz}',
    ],
    [
      'a block-style resolution',
      'resolution:\n      tarball: https://evil.example/pkg.tgz',
    ],
    ['a missing resolution', 'cpu: [x64]'],
  ])('rejects %s', (_, resolution) => {
    expect(findLockfileIssues(lockfile({ resolution }))).toEqual([
      {
        path: PKG_RESOLUTION,
        message: expect.stringMatching(/^resolution outside the npm registry/),
      },
    ]);
  });

  it('rejects a package written on one line', () => {
    const content = lockfile().replace(
      `  pkg@1.0.0:\n    resolution: {integrity: ${INTEGRITY}}`,
      '  pkg@1.0.0: {resolution: {tarball: https://evil.example/pkg.tgz}}',
    );
    expect(findLockfileIssues(content)).toEqual([
      {
        path: PKG_RESOLUTION,
        message: expect.stringMatching(/^resolution outside the npm registry/),
      },
    ]);
  });

  it.each([
    'https://evil.example/pkg.tgz',
    'git+ssh://git@github.com/evil/pkg.git',
    'git@github.com:evil/pkg.git',
    'github:evil/pkg',
    'gitlab:evil/pkg',
    'bitbucket:evil/pkg',
    "'https://evil.example/pkg.tgz'",
    "'git+ssh://git@1.2.3.4/evil/pkg.git'",
    "'https://evil.example/pkg@1.tgz'",
    'file:packages/shared',
    'file:../../../pkg.tgz',
    "'file:../../../x@1'",
  ])('rejects the version %s', (version) => {
    expect(
      findLockfileIssues(lockfile({ version: `version: ${version}` })),
    ).toEqual([
      {
        path: PKG_VERSION,
        message: expect.stringMatching(/^version outside the npm registry/),
      },
    ]);
  });

  it.each([
    'link:../../../outside',
    "'link:../../../outside'",
    'link:/etc/pkg',
    "'link:../../../outside@1'",
    '"link:..\\\\..\\\\..\\\\pkg"',
  ])('rejects the link %s', (version) => {
    expect(
      findLockfileIssues(lockfile({ version: `version: ${version}` })),
    ).toEqual([
      {
        path: PKG_VERSION,
        message: expect.stringMatching(/^link outside the workspace/),
      },
    ]);
  });

  it('rejects a missing version', () => {
    expect(findLockfileIssues(lockfile({ version: 'optional: true' }))).toEqual(
      [{ path: PKG_VERSION, message: 'missing version' }],
    );
  });

  it('rejects an exotic snapshot dependency', () => {
    const snapshot = 'pkg@1.0.0: {dependencies: {foo: link:../outside}}';
    expect(findLockfileIssues(lockfile({ snapshot }))).toEqual([
      {
        path: 'snapshots.pkg@1.0.0.dependencies.foo',
        message: 'link outside the workspace: link:../outside',
      },
    ]);
  });

  it('rejects an exotic snapshot key', () => {
    const snapshot = 'pkg@https://evil.example/pkg.tgz: {}';
    expect(findLockfileIssues(lockfile({ snapshot }))).toEqual([
      {
        path: 'snapshots.pkg@https://evil.example/pkg.tgz',
        message:
          'version outside the npm registry: https://evil.example/pkg.tgz',
      },
    ]);
  });

  it('rejects invalid YAML', () => {
    const issues = findLockfileIssues(
      'packages:\n  pkg@1.0.0: {resolution: [\n',
    );
    expect(issues.length).toBeGreaterThan(0);
    expect(issues.every(({ path }) => path === '(yaml)')).toBe(true);
  });

  it.each([
    ['an alias', 'x: &x {tarball: https://evil.example/pkg.tgz}\ny: *x'],
    ['a merge key', 'x: {<<: {tarball: https://evil.example/pkg.tgz}}'],
    ['a tagged merge key', 'x: {!!merge <<: {a: 1}}'],
    ['a non-string key', 'x: {1: a}'],
  ])('rejects %s', (_, extra) => {
    expect(findLockfileIssues(`${lockfile()}${extra}\n`)).toEqual([
      { path: '(yaml)', message: expect.stringMatching(/not allowed$/) },
    ]);
  });

  it('rejects a YAML directive', () => {
    const content = `%YAML 1.1\n---\n${lockfile({ version: 'version: link:../../../outside' })}`;
    expect(findLockfileIssues(content)).toEqual([
      { path: '(yaml)', message: 'YAML directive not allowed' },
    ]);
  });

  it.each(['/tmp/x', '../outside'])('rejects the importer %s', (importer) => {
    const content = lockfile().replace('  apps/api:', `  ${importer}:`);
    expect(findLockfileIssues(content)).toEqual([
      {
        path: `importers.${importer}`,
        message: 'importer outside the repository',
      },
    ]);
  });

  it.each(['', 'hello', 'importers:\npackages:\n', 'lockfileVersion:\n'])(
    'rejects the non-lockfile %j',
    (content) => {
      expect(findLockfileIssues(content)).toEqual([
        { path: '(yaml)', message: 'not a pnpm lockfile' },
      ]);
    },
  );
});
