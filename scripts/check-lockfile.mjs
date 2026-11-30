import { readFileSync } from 'node:fs';
import { posix } from 'node:path';
import console from 'node:console';
import process from 'node:process';

/**
 * A lockfile line that resolves a package from outside the npm registry.
 *
 * @typedef {object} LockfileIssue
 * @property {number} line 1-indexed line number in the lockfile.
 * @property {string} message What is wrong with the line.
 */

const REGISTRY_RESOLUTION =
  /^\s+resolution: \{integrity: sha512-[A-Za-z0-9+/]+={0,2}\}$/;
const RESOLUTION = /^\s+resolution:/;
const VERSION = /^\s+version: (.+)$/;
const EXOTIC_VERSION = /^file:|:\/\/|^git[+:]|^github:/;
const IMPORTER = /^ {2}([^\s'"][^:]*|'[^']*'):$/;

/**
 * Finds every entry of a `pnpm-lock.yaml` that does not come from the npm
 * registry: a `tarball:`, git or directory resolution, a `file:`, URL or git
 * version, or a `link:` that points outside the repository.
 *
 * The check reads lines instead of parsing YAML because pnpm always writes
 * resolutions on one line in flow style, and any other shape is rejected.
 *
 * @param {string} lockfile Content of `pnpm-lock.yaml`.
 * @returns {LockfileIssue[]} The issues found, empty when the lockfile is clean.
 */
export function findLockfileIssues(lockfile) {
  /** @type {LockfileIssue[]} */
  const issues = [];
  let section = '';
  let importer = '';

  lockfile.split('\n').forEach((text, index) => {
    const line = index + 1;

    if (/^\S/.test(text)) {
      section = text;
      importer = '';
      return;
    }

    const importerMatch = section === 'importers:' ? IMPORTER.exec(text) : null;
    if (importerMatch) {
      importer = importerMatch[1].replace(/^'|'$/g, '');
      return;
    }

    if (RESOLUTION.test(text) && !REGISTRY_RESOLUTION.test(text)) {
      issues.push({ line, message: 'resolution outside the npm registry' });
      return;
    }

    const version = VERSION.exec(text)?.[1];
    if (version === undefined) return;

    if (EXOTIC_VERSION.test(version)) {
      issues.push({
        line,
        message: `version outside the npm registry: ${version}`,
      });
    } else if (
      version.startsWith('link:') &&
      !isInsideRepo(importer, version)
    ) {
      issues.push({ line, message: `link outside the repository: ${version}` });
    }
  });

  return issues;
}

/**
 * Tells whether a `link:` version, relative to its importer, stays inside the
 * repository. A link outside an importer has no base and is never inside.
 *
 * @param {string} importer Importer path, like `apps/api`, or empty.
 * @param {string} version The `link:` version.
 * @returns {boolean} True when the link target is inside the repository.
 */
function isInsideRepo(importer, version) {
  const target = version.slice('link:'.length);
  if (importer === '' || posix.isAbsolute(target)) return false;
  const resolved = posix.normalize(posix.join(importer, target));
  return resolved !== '..' && !resolved.startsWith('../');
}

if (import.meta.main) {
  const path = process.argv[2] ?? 'pnpm-lock.yaml';
  const issues = findLockfileIssues(readFileSync(path, 'utf8'));

  for (const { line, message } of issues) {
    console.error(`${path}:${line}: ${message}`);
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
