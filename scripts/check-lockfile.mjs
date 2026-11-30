import { readFileSync } from 'node:fs';
import { posix } from 'node:path';
import console from 'node:console';
import process from 'node:process';
import { parseAllDocuments } from 'yaml';

/**
 * A lockfile entry that resolves a package from outside the npm registry.
 *
 * @typedef {object} LockfileIssue
 * @property {string} path Where the entry is, like `packages.zod@4.1.0.resolution`.
 * @property {string} message What is wrong with the entry.
 */

const INTEGRITY = /^sha(1|256|384|512)-[A-Za-z0-9+/]+={0,2}$/;
const REGISTRY_VERSION = /^(@[^@/]+\/)?([^@]+@)?\d/;
const LOCAL_PROTOCOL = /^(link|file):(.*)$/;
// Importer fields that list dependencies, unlike `dependenciesMeta` or
// `publishDirectory`: dependencies, devDependencies, packageManagerDependencies...
const DEPENDENCY_GROUP = /^(d|\w+D)ependencies$/;

/**
 * Finds every entry of a `pnpm-lock.yaml` that does not come from the npm
 * registry: a resolution with anything else than an `integrity` hash
 * (`tarball:`, git, directory), or a version that is not a registry version
 * nor a `link:` or `file:` path inside the repository.
 *
 * Versions are checked against an allowlist, so a protocol pnpm adds later is
 * rejected until it is reviewed. A lockfile that is not valid YAML is rejected.
 *
 * @param {string} lockfile Content of `pnpm-lock.yaml`.
 * @returns {LockfileIssue[]} The issues found, empty when the lockfile is clean.
 */
export function findLockfileIssues(lockfile) {
  /** @type {LockfileIssue[]} */
  const issues = [];

  for (const document of parseAllDocuments(lockfile)) {
    for (const error of document.errors) {
      issues.push({ path: '(yaml)', message: error.message });
    }
    if (document.errors.length > 0) continue;

    const {
      importers = {},
      packages = {},
      snapshots = {},
    } = document.toJS() ?? {};

    for (const [importer, groups] of Object.entries(importers)) {
      for (const [group, dependencies] of Object.entries(groups ?? {})) {
        if (!DEPENDENCY_GROUP.test(group)) continue;
        for (const [name, dependency] of Object.entries(dependencies ?? {})) {
          checkVersion(issues, `importers.${importer}.${group}.${name}`, {
            base: importer,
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
            base: '.',
            version,
          });
        }
      }
    }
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
 * `@scope/name@1.0.0(peer@2.0.0)`.
 *
 * @param {LockfileIssue[]} issues Where to add the issue.
 * @param {string} path Where the key is.
 * @param {string} key The key.
 */
function checkKey(issues, path, key) {
  const separator = key.indexOf('@', 1);
  checkVersion(issues, path, {
    base: '.',
    version: separator === -1 ? undefined : key.slice(separator + 1),
  });
}

/**
 * Adds an issue unless the version is a registry version, or a `link:` or
 * `file:` path that stays inside the repository.
 *
 * @param {LockfileIssue[]} issues Where to add the issue.
 * @param {string} path Where the version is.
 * @param {{ base: string, version: unknown }} entry The version and the
 *   directory its relative paths start from.
 */
function checkVersion(issues, path, { base, version }) {
  if (typeof version !== 'string') {
    issues.push({ path, message: 'missing version' });
    return;
  }
  if (REGISTRY_VERSION.test(version)) return;

  const local = LOCAL_PROTOCOL.exec(version);
  if (local && isInsideRepo(base, local[2])) return;

  issues.push({
    path,
    message: local
      ? `path outside the repository: ${version}`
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
