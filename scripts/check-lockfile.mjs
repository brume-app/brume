import { readFileSync } from 'node:fs';
import { posix } from 'node:path';
import console from 'node:console';
import process from 'node:process';
import { isScalar, parseAllDocuments, visit } from 'yaml';

/**
 * A lockfile entry that resolves a package from outside the npm registry.
 *
 * @typedef {object} LockfileIssue
 * @property {string} path Where the entry is, like `packages.zod@4.1.0.resolution`.
 * @property {string} message What is wrong with the entry.
 */

const INTEGRITY = /^sha(1|256|384|512)-[A-Za-z0-9+/]+={0,2}$/;
// A registry version, optionally behind an alias name and with peer suffixes:
// `1.0.0`, `string-width@4.2.3`, `1.0.0(react@19.0.0)`. Never a `:`.
const REGISTRY_VERSION = /^(@[a-z0-9][\w.-]*\/)?([a-z0-9][\w.-]*@)?\d[^:]*$/i;
const WORKSPACE_LINK = /^link:(.*)$/;
// Importer fields that list dependencies, unlike `dependenciesMeta` or
// `publishDirectory`: dependencies, devDependencies, packageManagerDependencies...
const DEPENDENCY_GROUP = /^(d|\w+D)ependencies$/;

/**
 * Finds every entry of a `pnpm-lock.yaml` that does not come from the npm
 * registry: a resolution with anything else than an `integrity` hash
 * (`tarball:`, git, directory), or a version that is not a registry version
 * nor a workspace `link:` inside the repository. `file:` is always rejected.
 *
 * Versions are checked against an allowlist, so a protocol pnpm adds later is
 * rejected until it is reviewed. Invalid YAML, `%YAML` directives, aliases,
 * merge keys and non-string keys (which pnpm never writes), importers outside
 * the repository and a file without a `lockfileVersion` string are rejected.
 *
 * @param {string} lockfile Content of `pnpm-lock.yaml`.
 * @returns {LockfileIssue[]} The issues found, empty when the lockfile is clean.
 */
export function findLockfileIssues(lockfile) {
  /** @type {LockfileIssue[]} */
  const issues = [];
  let hasLockfileVersion = false;

  for (const document of parseAllDocuments(lockfile)) {
    for (const error of document.errors) {
      issues.push({ path: '(yaml)', message: error.message });
    }
    if (document.errors.length > 0) continue;

    // This parser and pnpm's can read the same text differently: a `%YAML`
    // directive changes how keys are typed, and aliases and merge keys can
    // hide entries. pnpm writes none of them, so they are all rejected.
    const before = issues.length;
    if (document.directives.yaml.explicit) {
      issues.push({ path: '(yaml)', message: 'YAML directive not allowed' });
    }
    visit(document, {
      Alias() {
        issues.push({ path: '(yaml)', message: 'YAML alias not allowed' });
      },
      Pair(_, pair) {
        // A real merge key holds a symbol, so it fails the string test too.
        if (!isScalar(pair.key) || typeof pair.key.value !== 'string') {
          issues.push({
            path: '(yaml)',
            message: 'non-string key not allowed',
          });
        } else if (pair.key.value === '<<') {
          issues.push({
            path: '(yaml)',
            message: 'YAML merge key not allowed',
          });
        }
      },
    });
    if (issues.length > before) continue;

    const content = document.toJS();
    if (typeof content !== 'object' || content === null) continue;
    hasLockfileVersion ||= typeof content.lockfileVersion === 'string';
    const importers = content.importers ?? {};
    const packages = content.packages ?? {};
    const snapshots = content.snapshots ?? {};

    for (const [importer, groups] of Object.entries(importers)) {
      if (!isInsideRepo('.', importer)) {
        issues.push({
          path: `importers.${importer}`,
          message: 'importer outside the repository',
        });
        continue;
      }
      for (const [group, dependencies] of Object.entries(groups ?? {})) {
        if (!DEPENDENCY_GROUP.test(group)) continue;
        for (const [name, dependency] of Object.entries(dependencies ?? {})) {
          checkVersion(issues, `importers.${importer}.${group}.${name}`, {
            importer,
            version: dependency?.version,
          });
        }
      }
    }

    for (const [key, entry] of Object.entries(packages)) {
      checkKey(issues, `packages.${key}`, key);
      if (!isRegistryResolution(entry?.resolution)) {
        issues.push({
          path: `packages.${key}.resolution`,
          message: `resolution outside the npm registry: ${JSON.stringify(entry?.resolution)}`,
        });
      }
    }

    for (const [key, snapshot] of Object.entries(snapshots)) {
      checkKey(issues, `snapshots.${key}`, key);
      for (const group of ['dependencies', 'optionalDependencies']) {
        for (const [name, version] of Object.entries(snapshot?.[group] ?? {})) {
          checkVersion(issues, `snapshots.${key}.${group}.${name}`, {
            importer: undefined,
            version,
          });
        }
      }
    }
  }

  if (issues.length === 0 && !hasLockfileVersion) {
    issues.push({ path: '(yaml)', message: 'not a pnpm lockfile' });
  }

  return issues;
}

/**
 * Tells whether a resolution only holds an integrity hash, which is the shape
 * pnpm writes for a package from the configured npm registry.
 *
 * @param {unknown} resolution The `resolution` field of a package.
 * @returns {boolean} True for a registry resolution.
 */
function isRegistryResolution(resolution) {
  if (typeof resolution !== 'object' || resolution === null) return false;
  const keys = Object.keys(resolution);
  return (
    keys.length === 1 &&
    keys[0] === 'integrity' &&
    typeof resolution.integrity === 'string' &&
    INTEGRITY.test(resolution.integrity)
  );
}

/**
 * Checks the version part of a `packages` or `snapshots` key, like
 * `@scope/name@1.0.0(peer@2.0.0)`. Peers in the suffix have their own
 * `packages` entry, which is checked on its own.
 *
 * @param {LockfileIssue[]} issues Where to add the issue.
 * @param {string} path Where the key is.
 * @param {string} key The key.
 */
function checkKey(issues, path, key) {
  const separator = key.indexOf('@', 1);
  checkVersion(issues, path, {
    importer: undefined,
    version: separator === -1 ? undefined : key.slice(separator + 1),
  });
}

/**
 * Adds an issue unless the version is a registry version, or a `link:` from
 * an importer that stays inside the repository.
 *
 * @param {LockfileIssue[]} issues Where to add the issue.
 * @param {string} path Where the version is.
 * @param {{ importer: string | undefined, version: unknown }} entry The
 *   version and the importer its `link:` starts from, if it is in an importer.
 */
function checkVersion(issues, path, { importer, version }) {
  if (typeof version !== 'string') {
    issues.push({ path, message: 'missing version' });
    return;
  }
  if (REGISTRY_VERSION.test(version)) return;

  const link = WORKSPACE_LINK.exec(version);
  if (link && importer !== undefined && isInsideRepo(importer, link[1])) return;

  issues.push({
    path,
    message: link
      ? `link outside the workspace: ${version}`
      : `version outside the npm registry: ${version}`,
  });
}

/**
 * Tells whether a relative path, from a directory of the repository, stays
 * inside the repository.
 *
 * @param {string} base Directory the path starts from, like `apps/api`.
 * @param {string} target The path.
 * @returns {boolean} True when the target is inside the repository.
 */
function isInsideRepo(base, target) {
  if (target === '' || posix.isAbsolute(target) || target.includes('\\')) {
    return false;
  }
  const resolved = posix.normalize(posix.join(base, target));
  return resolved !== '..' && !resolved.startsWith('../');
}

if (import.meta.main) {
  const path = process.argv[2] ?? 'pnpm-lock.yaml';
  const issues = findLockfileIssues(readFileSync(path, 'utf8'));

  for (const issue of issues) {
    console.error(`${path}: ${issue.path}: ${issue.message}`);
  }

  if (issues.length > 0) {
    console.error(
      `\n${issues.length} lockfile entries resolve outside the npm registry.`,
    );
    process.exitCode = 1;
  } else {
    console.log(`${path}: every package resolves from the npm registry.`);
  }
}
