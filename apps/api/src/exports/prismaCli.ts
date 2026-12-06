import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

/** The Prisma CLI of `apps/api`, the version the generated projects use. */
const prismaCli = createRequire(import.meta.url).resolve(
  'prisma/build/index.js',
);

/**
 * Prisma config of the temporary folder. Prisma 7 prints the SQL of
 * `migrate diff` only when the config has a `datasource`, even without a URL:
 * with no config, it prints nothing and exits 0.
 */
const PRISMA_CONFIG = 'export default { datasource: {} };\n';

/** What Prisma prints for two schemas with no difference. */
const EMPTY_DIFF = '-- This is an empty migration.';

/** Stops a stuck Prisma instead of blocking the export. */
const PRISMA_TIMEOUT_MS = 50_000;

/**
 * Writes the SQL that turns a database of the `from` schema into one of the
 * `to` schema, with `prisma migrate diff`. Needs no database.
 *
 * @param from - The Prisma schema of the database, or `undefined` for an
 * empty database.
 * @param to - The Prisma schema to reach.
 * @returns The SQL script, or `undefined` when the database needs no change.
 * @throws Error when Prisma fails, or prints nothing at all.
 */
export async function migrateDiff(
  from: string | undefined,
  to: string,
): Promise<string | undefined> {
  const folder = await mkdtemp(join(tmpdir(), 'brume-migrate-diff-'));
  try {
    await writeFile(join(folder, 'prisma.config.ts'), PRISMA_CONFIG);
    await writeFile(join(folder, 'to.prisma'), to);
    if (from !== undefined) await writeFile(join(folder, 'from.prisma'), from);

    const { code, stdout, stderr } = await runPrisma(folder, [
      'migrate',
      'diff',
      ...(from === undefined
        ? ['--from-empty']
        : ['--from-schema', 'from.prisma']),
      '--to-schema',
      'to.prisma',
      '--script',
      '--exit-code',
    ]);
    // With --exit-code: 0 when the schemas match, 2 when they differ.
    if (code === 2 && stdout.trim()) return stdout;
    if (code === 0 && stdout.includes(EMPTY_DIFF)) return undefined;
    const status =
      code === undefined ? 'stopped by the timeout' : `exit code ${code}`;
    throw new Error(
      `prisma migrate diff failed (${status}):\n${stderr}${stdout}`,
    );
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

/**
 * Runs the Prisma CLI in `folder`, where it reads `prisma.config.ts`.
 *
 * @param env - Variables added to the environment, such as `DATABASE_URL`.
 * @returns The exit code and both outputs, also when the command fails. The
 * code is `undefined` when the timeout stopped Prisma.
 */
export async function runPrisma(
  folder: string,
  args: string[],
  env: Record<string, string> = {},
): Promise<{ code: number | undefined; stdout: string; stderr: string }> {
  try {
    const { stdout, stderr } = await promisify(execFile)(
      process.execPath,
      [prismaCli, ...args],
      {
        cwd: folder,
        env: { ...process.env, ...env, CHECKPOINT_DISABLE: '1' },
        timeout: PRISMA_TIMEOUT_MS,
      },
    );
    return { code: 0, stdout, stderr };
  } catch (error) {
    const { code, stdout, stderr } = error as {
      code?: unknown;
      stdout?: string;
      stderr?: string;
    };
    return {
      code: typeof code === 'number' ? code : undefined,
      stdout: stdout ?? '',
      stderr: stderr ?? '',
    };
  }
}
