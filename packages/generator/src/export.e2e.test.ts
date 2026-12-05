import { blogProject } from '@brume/shared/fixtures';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { GeneratedFile } from './index';
import { generate } from './index';

/** Set to `1` to leave the stack running after the tests, for a demo or to debug a failure. */
const isKeepingStack = process.env.BRUME_E2E_KEEP === '1';

/** Stops a stuck `docker compose` command before the 60-second test timeout. */
const COMMAND_TIMEOUT = 50_000;

/**
 * Stops `docker compose up` before the 600-second hook timeout, so the logs
 * are added to the error and `down` runs once `up` has stopped.
 */
const UP_TIMEOUT = 540_000;

/** The content of a generated file, or an error naming the missing path. */
function contentOf(files: GeneratedFile[], path: string): string {
  const file = files.find((f) => f.path === path);
  if (!file) {
    throw new Error(`The export has no ${path}`);
  }
  return file.content;
}

describe('export of blogProject, started with docker compose', () => {
  const projectName = `brume-e2e-${randomUUID().slice(0, 8)}`;
  let folder: string | undefined;
  let files: GeneratedFile[] = [];
  let isUpAttempted = false;

  /**
   * Runs `docker compose` on the exported folder. Variables of `.env.example`
   * and `COMPOSE_*` variables set on this machine are removed, so the stack
   * uses the generated files and defaults, and both host ports are `0`, so
   * Docker picks free ones. Rejects with the whole output when the command
   * fails or runs longer than `timeout` milliseconds.
   */
  async function compose(
    args: string[],
    timeout = COMMAND_TIMEOUT,
  ): Promise<string> {
    const exampleKeys = new Set(
      [...contentOf(files, '.env.example').matchAll(/^(\w+)=/gm)].map(
        ([, key]) => key,
      ),
    );
    const env = Object.fromEntries(
      Object.entries(process.env).filter(
        ([key]) => !exampleKeys.has(key) && !key.startsWith('COMPOSE_'),
      ),
    );
    try {
      const { stdout } = await promisify(execFile)(
        'docker',
        ['compose', '--project-name', projectName, ...args],
        {
          cwd: folder,
          env: { ...env, PORT: '0', POSTGRES_PORT: '0' },
          maxBuffer: 64 * 1024 * 1024,
          timeout,
        },
      );
      return stdout;
    } catch (error) {
      const { stdout = '', stderr = '' } = error as {
        stdout?: string;
        stderr?: string;
      };
      throw new Error(
        `docker compose ${args.join(' ')} failed:\n${stdout}${stderr}`,
        { cause: error },
      );
    }
  }

  /**
   * The command that stops the stack and removes what it created. It names
   * the compose file, so a `COMPOSE_FILE` set on this machine cannot change it.
   */
  const stopCommand = () =>
    `cd '${folder}' && docker compose -f docker-compose.yml --project-name ${projectName} down --volumes --rmi local`;

  beforeAll(async () => {
    const result = await generate(blogProject);
    if (!result.ok) {
      throw new Error(
        `blogProject has issues: ${JSON.stringify(result.issues)}`,
      );
    }
    files = result.files;

    folder = await mkdtemp(join(tmpdir(), 'brume-e2e-'));
    for (const file of files) {
      await mkdir(dirname(join(folder, file.path)), { recursive: true });
      await writeFile(join(folder, file.path), file.content);
    }

    isUpAttempted = true;
    try {
      await compose(
        ['up', '--build', '--wait', '--wait-timeout', '300'],
        UP_TIMEOUT,
      );
    } catch (error) {
      // --wait only says a container is unhealthy: add the logs that say why.
      const logs = await compose(['logs', '--no-color']).catch(() => '');
      throw new Error(`${(error as Error).message}\n${logs}`, {
        cause: error,
      });
    }
  });

  afterAll(async () => {
    if (!folder) {
      return;
    }
    if (!isUpAttempted) {
      await rm(folder, { recursive: true, force: true });
      return;
    }
    if (isKeepingStack) {
      const app = (
        await compose(['port', 'app', '3000']).catch(() => '')
      ).trim();
      console.info(
        [
          `Stack left running: ${projectName}`,
          `Folder: ${folder}`,
          app ? `App: http://${app}` : 'App: not running',
          `Stop it: ${stopCommand()}`,
        ].join('\n'),
      );
      return;
    }
    try {
      await compose(['down', '--volumes', '--rmi', 'local'], 120_000);
    } catch (error) {
      // Keep the folder: the cleanup needs its compose file to run again.
      throw new Error(
        `${(error as Error).message}\nThe export is kept. Clean up with: ${stopCommand()}`,
        { cause: error },
      );
    }
    await rm(folder, { recursive: true, force: true });
  });

  it('creates a table for every model of the Prisma schema', async () => {
    const models = [
      ...contentOf(files, 'prisma/schema.prisma').matchAll(/^model (\w+) \{/gm),
    ].map(([, name]) => name);

    const tables = await compose([
      'exec',
      '-T',
      'postgres',
      'sh',
      '-c',
      `psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -At -c "SELECT tablename FROM pg_tables WHERE schemaname = 'public'"`,
    ]);
    // Prisma names the join tables of many-to-many relations _AToB: not models.
    const modelTables = tables
      .trim()
      .split('\n')
      .filter((table) => !table.startsWith('_'));

    expect(models).not.toHaveLength(0);
    expect(modelTables.sort()).toEqual(models.sort());
  });

  it('answers GET /health with status ok', async () => {
    const address = (await compose(['port', 'app', '3000'])).trim();

    const response = await fetch(`http://${address}/health`);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok' });
  });
});
