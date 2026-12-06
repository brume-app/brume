import 'reflect-metadata';
import { randomBytes } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Field, Project } from '@brume/shared';
import { blogProject, shopProject } from '@brume/shared/fixtures';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { ExportsModule } from './exports.module.js';
import { ExportsService } from './exports.service.js';
import { runPrisma } from './prismaCli.js';

/** A few exports, each with several `prisma migrate diff`, then a deploy. */
const HISTORY_TIMEOUT_MS = 180_000;

/** Each version of a project is the previous one, changed by one step. */
function versions(
  project: Project,
  steps: ((copy: Project) => void)[],
): Project[] {
  const all = [project];
  for (const step of steps) {
    const copy = structuredClone(all[all.length - 1]);
    step(copy);
    all.push(copy);
  }
  return all;
}

function fieldOf(project: Project, modelId: string, fieldId: string): Field {
  const field = project.models
    .find(({ id }) => id === modelId)
    ?.fields.find(({ id }) => id === fieldId);
  if (!field) throw new Error(`No field ${modelId}/${fieldId}`);
  return field;
}

const optionalString = (id: string, name: string): Field => ({
  id,
  name,
  type: 'string',
  required: false,
  unique: false,
});

const blogVersions = versions(blogProject, [
  // An added field
  (copy) => copy.models[0].fields.push(optionalString('user-bio', 'bio')),
  // A removed field
  (copy) => {
    copy.models[1].fields = copy.models[1].fields.filter(
      ({ id }) => id !== 'post-content',
    );
  },
  // A new model, with a many-to-many relation: a join table
  (copy) => {
    copy.models.push({
      id: 'tag',
      name: 'Tag',
      fields: [optionalString('tag-label', 'label')],
    });
    copy.relations.push({
      id: 'post-tags',
      from: 'post',
      to: 'tag',
      kind: 'many-to-many',
    });
  },
  // A new unique constraint
  (copy) => {
    fieldOf(copy, 'tag', 'tag-label').unique = true;
  },
]);

const shopVersions = versions(shopProject, [
  // A new enum value, used as the default in the same export
  (copy) => {
    const role = fieldOf(copy, 'user', 'user-role');
    if (role.type !== 'enum') throw new Error('user-role is not an enum');
    role.enumValues.push('GUEST');
    role.defaultValue = 'GUEST';
  },
  // A removed enum value: Prisma writes its own BEGIN and COMMIT
  (copy) => {
    const status = fieldOf(copy, 'product', 'product-status');
    if (status.type !== 'enum')
      throw new Error('product-status is not an enum');
    status.enumValues = ['DRAFT', 'PUBLISHED'];
  },
  // A type change done in place: number to string
  (copy) => {
    const price = fieldOf(copy, 'product', 'product-price');
    Object.assign(price, { type: 'string' });
  },
  // A removed relation: its foreign key goes
  (copy) => {
    copy.relations = copy.relations.filter(({ id }) => id !== 'user-profile');
  },
]);

describe('the migration history of an export', () => {
  let prisma: PrismaService;
  let exports: ExportsService;
  const createdIds: string[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [ExportsModule],
    }).compile();
    await moduleRef.init();
    prisma = moduleRef.get(PrismaService);
    exports = moduleRef.get(ExportsService);
  });

  afterAll(async () => {
    await prisma.project.deleteMany({ where: { id: { in: createdIds } } });
    await prisma.$disconnect();
  });

  /** Exports every version in turn, and returns the history and the last schema. */
  async function exportAll(all: Project[]) {
    const { id } = await prisma.project.create({
      data: { name: all[0].name, document: all[0] },
    });
    createdIds.push(id);
    let migrations = await exports.record(id);
    for (const document of all.slice(1)) {
      await prisma.project.update({ where: { id }, data: { document } });
      migrations = await exports.record(id);
    }
    const { schema } = await prisma.projectExport.findUniqueOrThrow({
      where: { projectId: id },
    });
    return { migrations, schema };
  }

  /** Runs `use` with the URL of a new empty database, dropped afterwards. */
  async function withEmptyDatabase(use: (url: string) => Promise<void>) {
    const name = `brume_history_${randomBytes(6).toString('hex')}`;
    await prisma.$executeRawUnsafe(`CREATE DATABASE "${name}"`);
    try {
      const url = new URL(process.env.DATABASE_URL ?? '');
      url.pathname = `/${name}`;
      await use(url.toString());
    } finally {
      await prisma.$executeRawUnsafe(
        `DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`,
      );
    }
  }

  /**
   * Writes the `prisma` folder of an export, applies its migrations to an
   * empty database with `migrate deploy`, then compares the database with the
   * schema.
   *
   * @returns The result of `migrate diff --exit-code`: code 0 when the
   * database matches the schema, 2 when it does not.
   */
  async function deployAndDiff(
    migrations: { name: string; sql: string }[],
    schema: string,
  ) {
    const folder = await mkdtemp(join(tmpdir(), 'brume-history-'));
    try {
      for (const { name, sql } of migrations) {
        await mkdir(join(folder, 'prisma/migrations', name), {
          recursive: true,
        });
        await writeFile(
          join(folder, 'prisma/migrations', name, 'migration.sql'),
          sql,
        );
      }
      await writeFile(
        join(folder, 'prisma/migrations/migration_lock.toml'),
        'provider = "postgresql"\n',
      );
      await writeFile(join(folder, 'prisma/schema.prisma'), schema);
      await writeFile(
        join(folder, 'prisma.config.ts'),
        `export default {
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: process.env.DATABASE_URL },
};
`,
      );

      let diff: Awaited<ReturnType<typeof runPrisma>> | undefined;
      await withEmptyDatabase(async (url) => {
        const env = { DATABASE_URL: url };
        const deploy = await runPrisma(folder, ['migrate', 'deploy'], env);
        expect(deploy, deploy.stdout + deploy.stderr).toMatchObject({
          code: 0,
        });
        diff = await runPrisma(
          folder,
          [
            'migrate',
            'diff',
            '--from-config-datasource',
            '--to-schema',
            'prisma/schema.prisma',
            '--script',
            '--exit-code',
          ],
          env,
        );
      });
      if (!diff) throw new Error('migrate diff did not run');
      return diff;
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  }

  it.each([
    ['blog', blogVersions],
    ['shop', shopVersions],
  ])(
    'brings an empty database to the last schema of the %s project',
    async (_name, all) => {
      const { migrations, schema } = await exportAll(all);
      expect(migrations.length).toBeGreaterThan(all.length - 1);

      const diff = await deployAndDiff(migrations, schema);

      expect(diff, diff.stdout + diff.stderr).toMatchObject({ code: 0 });
    },
    HISTORY_TIMEOUT_MS,
  );

  it(
    'finds the difference when a migration is missing',
    async () => {
      const { migrations, schema } = await exportAll(blogVersions);

      const diff = await deployAndDiff(migrations.slice(0, -1), schema);

      expect(diff.code).toBe(2);
      expect(diff.stdout).toContain('CREATE UNIQUE INDEX "Tag_label_key"');
    },
    HISTORY_TIMEOUT_MS,
  );
});
