import 'reflect-metadata';
import { randomBytes } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Field, Project } from '@brume/shared';
import { blogProject, shopProject } from '@brume/shared/fixtures';
import { Test } from '@nestjs/testing';
import { PrismaPg } from '@prisma/adapter-pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ExportsModule } from './exports.module.js';
import { ExportsService } from './exports.service.js';
import { runPrisma } from './prismaCli.js';

/** A few exports, each with several `prisma migrate diff`, then a deploy. */
const HISTORY_TIMEOUT_MS = 180_000;

/** A version of a project, with the values its export gives the existing rows. */
interface Version {
  document: Project;
  values?: Record<string, unknown>;
}

/**
 * Each version is the previous one, changed by one step. A step can return
 * the values its export gives the existing rows.
 */
function versions(
  project: Project,
  steps: ((copy: Project) => Record<string, unknown> | undefined)[],
): Version[] {
  const all: Version[] = [{ document: project }];
  for (const step of steps) {
    const document = structuredClone(all[all.length - 1].document);
    const values = step(document);
    all.push({ document, values });
  }
  return all;
}

function modelOf(project: Project, id: string) {
  const model = project.models.find((candidate) => candidate.id === id);
  if (!model) throw new Error(`No model ${id}`);
  return model;
}

function fieldOf(project: Project, modelId: string, fieldId: string): Field {
  const field = modelOf(project, modelId).fields.find(
    ({ id }) => id === fieldId,
  );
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
  // 1. An added field
  (copy) => {
    modelOf(copy, 'user').fields.push(optionalString('user-bio', 'bio'));
  },
  // 2. A removed field
  (copy) => {
    const post = modelOf(copy, 'post');
    post.fields = post.fields.filter(({ id }) => id !== 'post-content');
  },
  // 3. A new model, with a many-to-many relation: a join table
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
  // 4. A new unique constraint
  (copy) => {
    fieldOf(copy, 'tag', 'tag-label').unique = true;
  },
  // 5. Renames: `User` (with the foreign keys of `Post` and `Comment`), a
  // field, and `Tag`, which now sorts before `Post` in the join table.
  (copy) => {
    modelOf(copy, 'user').name = 'Author';
    fieldOf(copy, 'post', 'post-title').name = 'headline';
    modelOf(copy, 'tag').name = 'Badge';
  },
  // 6. A field that becomes required, and a new required field
  (copy) => {
    fieldOf(copy, 'user', 'user-bio').required = true;
    modelOf(copy, 'user').fields.push({
      ...optionalString('user-nickname', 'nickname'),
      required: true,
    });
    return { 'user-bio': 'No bio yet', 'user-nickname': "O'Brien" };
  },
  // 7. A type change that creates a required column again
  (copy) => {
    Object.assign(fieldOf(copy, 'comment', 'comment-body'), { type: 'number' });
    return { 'comment-body': 0 };
  },
]);

const shopVersions = versions(shopProject, [
  // 1. A new enum value, used as the default in the same export
  (copy) => {
    const role = fieldOf(copy, 'user', 'user-role');
    if (role.type !== 'enum') throw new Error('user-role is not an enum');
    role.enumValues.push('GUEST');
    role.defaultValue = 'GUEST';
  },
  // 2. A removed enum value: Prisma writes its own BEGIN and COMMIT
  (copy) => {
    const status = fieldOf(copy, 'product', 'product-status');
    if (status.type !== 'enum')
      throw new Error('product-status is not an enum');
    status.enumValues = ['DRAFT', 'PUBLISHED'];
  },
  // 3. A type change done in place: number to string
  (copy) => {
    Object.assign(fieldOf(copy, 'product', 'product-price'), {
      type: 'string',
    });
  },
  // 4. A removed relation: its foreign key goes
  (copy) => {
    copy.relations = copy.relations.filter(({ id }) => id !== 'user-profile');
  },
  // 5. Renames: `Category`, which now sorts after `Product` in the join
  // table, and an enum field, with its enum type
  (copy) => {
    modelOf(copy, 'category').name = 'Shelf';
    fieldOf(copy, 'user', 'user-role').name = 'kind';
  },
  // 6. Two fields that swap their names
  (copy) => {
    fieldOf(copy, 'product', 'product-name').name = 'price';
    fieldOf(copy, 'product', 'product-price').name = 'name';
  },
  // 7. A new required enum field: its type is created and used in one export
  (copy) => {
    modelOf(copy, 'product').fields.push({
      id: 'product-size',
      name: 'size',
      type: 'enum',
      enumValues: ['S', 'M', 'L'],
      required: true,
      unique: false,
    });
    return { 'product-size': 'M' };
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

  /**
   * Exports every version in turn, confirming the changes that lose data.
   *
   * @returns The history after each export, and the last schema.
   */
  async function exportAll(all: Version[]) {
    const { id } = await prisma.project.create({
      data: { name: all[0].document.name, document: all[0].document },
    });
    createdIds.push(id);
    const histories = [];
    for (const [index, { document, values }] of all.entries()) {
      if (index > 0) {
        await prisma.project.update({ where: { id }, data: { document } });
      }
      // Like the builder: read the changes, then confirm the ones that lose data.
      const { dataLoss } = await exports.changes(id);
      const confirmed = dataLoss.map((change) => change.id);
      histories.push(await exports.record(id, { values, confirmed }));
    }
    const { schema } = await prisma.projectExport.findUniqueOrThrow({
      where: { projectId: id },
    });
    return { histories, schema };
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
   * Writes the `prisma` folder of an export to a new folder, then applies its
   * migrations to the database at `url` with `migrate deploy`.
   *
   * @returns The result of `migrate diff --exit-code` between the database and
   * the schema: code 0 when they match, 2 when they do not.
   */
  async function deploy(
    url: string,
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

      const env = { DATABASE_URL: url };
      const deployed = await runPrisma(folder, ['migrate', 'deploy'], env);
      expect(deployed, deployed.stdout + deployed.stderr).toMatchObject({
        code: 0,
      });
      return await runPrisma(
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
      const { histories, schema } = await exportAll(all);

      await withEmptyDatabase(async (url) => {
        const diff = await deploy(url, histories[histories.length - 1], schema);
        expect(diff, diff.stdout + diff.stderr).toMatchObject({ code: 0 });
      });
    },
    HISTORY_TIMEOUT_MS,
  );

  it(
    'finds the difference when a migration is missing',
    async () => {
      const { histories, schema } = await exportAll(blogVersions);

      await withEmptyDatabase(async (url) => {
        const diff = await deploy(url, histories[4], schema);
        expect(diff.code).toBe(2);
      });
    },
    HISTORY_TIMEOUT_MS,
  );

  it(
    'keeps the rows through renames, new required fields and a type change',
    async () => {
      const { histories, schema } = await exportAll(blogVersions);
      const ids = {
        user: '00000000-0000-7000-8000-000000000001',
        post: '00000000-0000-7000-8000-000000000002',
        comment: '00000000-0000-7000-8000-000000000003',
        tag: '00000000-0000-7000-8000-000000000004',
      };

      await withEmptyDatabase(async (url) => {
        const client = new PrismaClient({
          adapter: new PrismaPg({ connectionString: url }),
        });
        try {
          // The database of the 5th export (step 4), with rows in every table.
          const before = histories[4];
          await deploy(url, before, schema);
          for (const statement of [
            `INSERT INTO "User" (id, email, name) VALUES ('${ids.user}', 'ada@example.com', 'Ada')`,
            `INSERT INTO "Post" (id, title, "userId") VALUES ('${ids.post}', 'Hello', '${ids.user}')`,
            `INSERT INTO "Comment" (id, body, "postId", "userId") VALUES ('${ids.comment}', 'Nice', '${ids.post}', '${ids.user}')`,
            `INSERT INTO "Tag" (id, label) VALUES ('${ids.tag}', 'news')`,
            `INSERT INTO "_PostToTag" ("A", "B") VALUES ('${ids.post}', '${ids.tag}')`,
          ]) {
            await client.$executeRawUnsafe(statement);
          }

          const diff = await deploy(
            url,
            histories[histories.length - 1],
            schema,
          );
          expect(diff, diff.stdout + diff.stderr).toMatchObject({ code: 0 });

          expect(
            await client.$queryRawUnsafe(
              'SELECT id, email, name, bio, nickname FROM "Author"',
            ),
          ).toEqual([
            {
              id: ids.user,
              email: 'ada@example.com',
              name: 'Ada',
              bio: 'No bio yet',
              nickname: "O'Brien",
            },
          ]);
          expect(
            await client.$queryRawUnsafe(
              'SELECT id, headline, "authorId" FROM "Post"',
            ),
          ).toEqual([{ id: ids.post, headline: 'Hello', authorId: ids.user }]);
          expect(
            await client.$queryRawUnsafe('SELECT id, label FROM "Badge"'),
          ).toEqual([{ id: ids.tag, label: 'news' }]);
          // `Badge` sorts before `Post`: the link moved from (A, B) to (B, A).
          expect(
            await client.$queryRawUnsafe('SELECT "A", "B" FROM "_BadgeToPost"'),
          ).toEqual([{ A: ids.tag, B: ids.post }]);
          // The type change created the column again: the given value.
          expect(
            await client.$queryRawUnsafe(
              'SELECT id, body, "authorId" FROM "Comment"',
            ),
          ).toEqual([{ id: ids.comment, body: 0, authorId: ids.user }]);
        } finally {
          await client.$disconnect();
        }
      });
    },
    HISTORY_TIMEOUT_MS,
  );
});
