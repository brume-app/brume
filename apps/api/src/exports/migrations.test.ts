import type { Project } from '@brume/shared';
import { blogProject, shopProject } from '@brume/shared/fixtures';
import { describe, expect, it } from 'vitest';
import {
  ExportRefusedError,
  type ExportSnapshot,
  nameMigrations,
  planExport,
  ProjectIssuesError,
} from './migrations.js';

/** Each `prisma migrate diff` takes about a second. */
const PRISMA_TIMEOUT_MS = 60_000;

/** A copy of `project`, changed by `change`. */
function changed(project: Project, change: (copy: Project) => void): Project {
  const copy = structuredClone(project);
  change(copy);
  return copy;
}

function modelOf(project: Project, id: string) {
  const model = project.models.find((candidate) => candidate.id === id);
  if (!model) throw new Error(`No model ${id}`);
  return model;
}

/** The last export of a project exported once. */
async function exportedOnce(project: Project): Promise<ExportSnapshot> {
  const { schema } = await planExport(undefined, project);
  return { document: project, schema };
}

/** The SQL statements of a migration, without comments, `BEGIN` and `COMMIT`. */
function statements(sql: string): string[] {
  return sql
    .split('\n')
    .filter((line) => line && !line.startsWith('--'))
    .filter((line) => line !== 'BEGIN;' && line !== 'COMMIT;');
}

describe('planExport', () => {
  it(
    'creates every table in one transaction on the first export',
    async () => {
      const plan = await planExport(undefined, blogProject);

      expect(plan.migrations.map(({ label }) => label)).toEqual(['init']);
      const [{ sql }] = plan.migrations;
      expect(sql).toMatch(/^-- One transaction[^\n]*\nBEGIN;\n/);
      expect(sql).toMatch(/\nCOMMIT;\n$/);
      for (const table of ['User', 'Post', 'Comment']) {
        expect(sql).toContain(`CREATE TABLE "${table}"`);
      }
      expect(plan.schema).toContain('model Comment {');
    },
    PRISMA_TIMEOUT_MS,
  );

  it(
    'adds no migration when the database needs no change',
    async () => {
      const previous = await exportedOnce(blogProject);
      // Neither the name of the project nor its layout reach the schema.
      const project = changed(blogProject, (copy) => {
        copy.name = 'My blog';
        copy.layout = {};
      });

      expect(await planExport(previous, project)).toEqual({
        schema: previous.schema,
        migrations: [],
      });
    },
    PRISMA_TIMEOUT_MS,
  );

  it(
    'adds the column of a new field',
    async () => {
      const previous = await exportedOnce(blogProject);
      const project = changed(blogProject, (copy) => {
        modelOf(copy, 'user').fields.push({
          id: 'user-bio',
          name: 'bio',
          type: 'string',
          required: false,
          unique: false,
        });
      });

      const { migrations } = await planExport(previous, project);

      expect(migrations.map(({ label }) => label)).toEqual(['update']);
      expect(statements(migrations[0].sql)).toEqual([
        'ALTER TABLE "User" ADD COLUMN     "bio" TEXT;',
      ]);
    },
    PRISMA_TIMEOUT_MS,
  );

  it(
    'drops the column of a removed field',
    async () => {
      const previous = await exportedOnce(blogProject);
      const project = changed(blogProject, (copy) => {
        const post = modelOf(copy, 'post');
        post.fields = post.fields.filter(({ id }) => id !== 'post-content');
      });

      const { migrations } = await planExport(previous, project, {
        confirmed: ['field-removed:post-content'],
      });

      expect(statements(migrations[0].sql)).toEqual([
        'ALTER TABLE "Post" DROP COLUMN "content";',
      ]);
    },
    PRISMA_TIMEOUT_MS,
  );

  it(
    'adds a new enum value in its own migration, before using it as a default',
    async () => {
      const previous = await exportedOnce(shopProject);
      const project = changed(shopProject, (copy) => {
        const role = modelOf(copy, 'user').fields.find(
          ({ id }) => id === 'user-role',
        );
        if (role?.type !== 'enum') throw new Error('No enum field user-role');
        role.enumValues.push('GUEST');
        role.defaultValue = 'GUEST';
      });

      const { migrations } = await planExport(previous, project);

      expect(migrations.map(({ label }) => label)).toEqual([
        'add_enum_values',
        'update',
      ]);
      expect(statements(migrations[0].sql)).toEqual([
        `ALTER TYPE "UserRole" ADD VALUE 'GUEST';`,
      ]);
      expect(statements(migrations[1].sql)).toEqual([
        `ALTER TABLE "User" ALTER COLUMN "role" SET DEFAULT 'GUEST';`,
      ]);
    },
    PRISMA_TIMEOUT_MS,
  );

  it(
    'keeps one transaction when Prisma writes its own BEGIN and COMMIT',
    async () => {
      const previous = await exportedOnce(shopProject);
      const project = changed(shopProject, (copy) => {
        const status = modelOf(copy, 'product').fields.find(
          ({ id }) => id === 'product-status',
        );
        if (status?.type !== 'enum') throw new Error('No enum field');
        status.enumValues = ['DRAFT', 'PUBLISHED'];
      });

      const { migrations } = await planExport(previous, project, {
        confirmed: ['enum-value-removed:product-status:ARCHIVED'],
      });

      const [{ sql }] = migrations;
      expect(sql).toContain('CREATE TYPE "ProductStatus_new"');
      expect(sql.match(/^BEGIN;$/gm)).toHaveLength(1);
      expect(sql.match(/^COMMIT;$/gm)).toHaveLength(1);
      expect(sql).toMatch(/\nCOMMIT;\n$/);
    },
    PRISMA_TIMEOUT_MS,
  );

  it(
    'renames a model, a field and an enum instead of dropping them',
    async () => {
      const previous = await exportedOnce(shopProject);
      const project = changed(shopProject, (copy) => {
        const user = modelOf(copy, 'user');
        user.name = 'Customer';
        user.fields[1].name = 'kind';
        modelOf(copy, 'product').fields[0].name = 'title';
      });

      const { migrations } = await planExport(previous, project);

      expect(migrations.map(({ label }) => label)).toEqual(['update']);
      const sql = migrations[0].sql;
      expect(sql).not.toMatch(/DROP|ADD COLUMN|CREATE TABLE/);
      expect(statements(sql)).toEqual(
        expect.arrayContaining([
          'ALTER TABLE "User" RENAME TO "Customer";',
          'ALTER TYPE "UserRole" RENAME TO "CustomerKind";',
          'ALTER TABLE "Customer" RENAME COLUMN "role" TO "kind";',
          'ALTER TABLE "Profile" RENAME COLUMN "userId" TO "customerId";',
          'ALTER TABLE "Product" RENAME COLUMN "name" TO "title";',
        ]),
      );
    },
    PRISMA_TIMEOUT_MS,
  );

  it(
    'adds a new required field as optional, fills it, then makes it required',
    async () => {
      const previous = await exportedOnce(blogProject);
      const project = changed(blogProject, (copy) => {
        modelOf(copy, 'user').fields.push({
          id: 'user-nickname',
          name: 'nickname',
          type: 'string',
          required: true,
          unique: false,
        });
      });

      const { migrations } = await planExport(previous, project, {
        values: { 'user-nickname': "O'Brien" },
      });

      expect(statements(migrations[0].sql)).toEqual([
        'ALTER TABLE "User" ADD COLUMN     "nickname" TEXT;',
        `UPDATE "User" SET "nickname" = 'O''Brien' WHERE "nickname" IS NULL;`,
        'ALTER TABLE "User" ALTER COLUMN "nickname" SET NOT NULL;',
      ]);
    },
    PRISMA_TIMEOUT_MS,
  );

  it(
    'fills an enum field that becomes required with a value of its type',
    async () => {
      const optionalRole = changed(shopProject, (copy) => {
        modelOf(copy, 'user').fields[1].required = false;
      });
      const previous = await exportedOnce(optionalRole);

      const { migrations } = await planExport(previous, shopProject, {
        values: { 'user-role': 'ADMIN' },
      });

      expect(statements(migrations[0].sql)).toEqual([
        `UPDATE "User" SET "role" = 'ADMIN'::"UserRole" WHERE "role" IS NULL;`,
        'ALTER TABLE "User" ALTER COLUMN "role" SET NOT NULL;',
      ]);
    },
    PRISMA_TIMEOUT_MS,
  );

  it(
    'refuses an export that misses a value for the existing rows',
    async () => {
      const previous = await exportedOnce(blogProject);
      const project = changed(blogProject, (copy) => {
        modelOf(copy, 'user').fields.push({
          id: 'user-nickname',
          name: 'nickname',
          type: 'string',
          required: true,
          unique: false,
        });
      });

      const plan = planExport(previous, project);

      await expect(plan).rejects.toBeInstanceOf(ExportRefusedError);
      await expect(plan).rejects.toMatchObject({
        issues: [
          {
            path: ['models', 0, 'fields', 2],
            message:
              'The existing rows need a value for this new required field',
          },
        ],
      });
    },
    PRISMA_TIMEOUT_MS,
  );

  it('refuses a project the generator refuses', async () => {
    const project = changed(blogProject, (copy) => {
      modelOf(copy, 'post').name = 'User';
    });

    const plan = planExport(undefined, project);

    await expect(plan).rejects.toBeInstanceOf(ProjectIssuesError);
    await expect(plan).rejects.toMatchObject({
      issues: expect.arrayContaining([
        expect.objectContaining({ path: ['models', 1, 'name'] }),
      ]),
    });
  });
});

describe('nameMigrations', () => {
  const now = new Date('2026-12-06T05:30:02.900Z');

  it('names a migration after the UTC time of the export', () => {
    expect(nameMigrations(['init'], now)).toEqual(['20261206053002_init']);
  });

  it('puts the migrations of one export one second apart', () => {
    expect(nameMigrations(['add_enum_values', 'update'], now)).toEqual([
      '20261206053002_add_enum_values',
      '20261206053003_update',
    ]);
  });

  it('names a migration after the last one, even when the clock is behind', () => {
    expect(nameMigrations(['update'], now, '20261206053002_init')).toEqual([
      '20261206053003_update',
    ]);
    expect(nameMigrations(['update'], now, '20261231235959_update')).toEqual([
      '20270101000000_update',
    ]);
  });
});
