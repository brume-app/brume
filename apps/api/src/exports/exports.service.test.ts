import 'reflect-metadata';
import type { Project } from '@brume/shared';
import { blogProject } from '@brume/shared/fixtures';
import {
  ConflictException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { ExportsModule } from './exports.module.js';
import { ExportsService } from './exports.service.js';

/** Each export runs `prisma migrate diff` about once per second. */
const EXPORT_TIMEOUT_MS = 60_000;

const unknownId = '01a1a000-0000-7000-8000-000000000000';

const withBio = structuredClone(blogProject);
withBio.models[0].fields.push({
  id: 'user-bio',
  name: 'bio',
  type: 'string',
  required: false,
  unique: false,
});

describe('ExportsService', () => {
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
    // Deleting a project deletes its export and its migrations.
    await prisma.project.deleteMany({ where: { id: { in: createdIds } } });
    await prisma.$disconnect();
  });

  async function saved(document: Project) {
    const { id } = await prisma.project.create({
      data: { name: document.name, document },
    });
    createdIds.push(id);
    return id;
  }

  async function save(id: string, document: Project) {
    await prisma.project.update({ where: { id }, data: { document } });
  }

  it(
    'records the first export, then appends only what changed',
    async () => {
      const id = await saved(blogProject);

      const first = await exports.record(id);
      expect(first).toEqual([
        {
          name: expect.stringMatching(/^\d{14}_init$/),
          sql: expect.any(String),
        },
      ]);
      expect(
        await prisma.projectExport.findUnique({ where: { projectId: id } }),
      ).toMatchObject({
        document: blogProject,
        schema: expect.stringContaining('model Comment {'),
      });

      // Exported again without a change: nothing to add.
      expect(await exports.record(id)).toEqual(first);

      await save(id, withBio);
      const second = await exports.record(id);
      expect(second).toHaveLength(2);
      // The first migration is never changed, and the new one sorts after it.
      expect(second[0]).toEqual(first[0]);
      expect(second[1].name).toMatch(/^\d{14}_update$/);
      expect(second[1].name > second[0].name).toBe(true);
      expect(second[1].sql).toContain('ADD COLUMN     "bio" TEXT');
    },
    EXPORT_TIMEOUT_MS,
  );

  it(
    'records one migration when the same change is exported twice at once',
    async () => {
      const id = await saved(blogProject);
      await exports.record(id);
      await save(id, withBio);

      const [one, other] = await Promise.all([
        exports.record(id),
        exports.record(id),
      ]);

      expect(one).toHaveLength(2);
      expect(other).toEqual(one);
    },
    EXPORT_TIMEOUT_MS,
  );

  it('refuses a project the generator refuses, and records nothing', async () => {
    const twoUsers = structuredClone(blogProject);
    twoUsers.models[1].name = 'User';
    const id = await saved(twoUsers);

    const error = await exports.record(id).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(UnprocessableEntityException);
    expect((error as UnprocessableEntityException).getResponse()).toMatchObject(
      {
        statusCode: 422,
        issues: expect.arrayContaining([
          expect.objectContaining({ path: ['models', 1, 'name'] }),
        ]),
      },
    );
    expect(
      await prisma.exportMigration.count({ where: { projectId: id } }),
    ).toBe(0);
    expect(
      await prisma.projectExport.findUnique({ where: { projectId: id } }),
    ).toBeNull();
  });

  it(
    'refuses an export that misses a value for the existing rows, and records nothing',
    async () => {
      const id = await saved(blogProject);
      const [first] = await exports.record(id);
      const withNickname = structuredClone(blogProject);
      withNickname.models[0].fields.push({
        id: 'user-nickname',
        name: 'nickname',
        type: 'string',
        required: true,
        unique: false,
      });
      await save(id, withNickname);

      const error = await exports.record(id).catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(UnprocessableEntityException);
      expect(
        (error as UnprocessableEntityException).getResponse(),
      ).toMatchObject({
        message: 'The export cannot keep the existing rows',
        issues: [{ path: ['models', 0, 'fields', 2] }],
      });
      expect(
        await exports.record(id, { values: { 'user-nickname': 'anon' } }),
      ).toEqual([
        first,
        expect.objectContaining({ name: expect.stringMatching(/_update$/) }),
      ]);
    },
    EXPORT_TIMEOUT_MS,
  );

  it(
    'refuses an export that loses data the user did not confirm, and records nothing',
    async () => {
      const id = await saved(blogProject);
      const [first] = await exports.record(id);
      const withoutContent = structuredClone(blogProject);
      withoutContent.models[1].fields.splice(1, 1);
      await save(id, withoutContent);

      const error = await exports
        .record(id, { confirmed: ['field-removed:post-title'] })
        .catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(ConflictException);
      expect((error as ConflictException).getResponse()).toEqual({
        statusCode: 409,
        error: 'Conflict',
        message: 'Confirm the changes that lose data',
        changes: [
          expect.objectContaining({ id: 'field-removed:post-content' }),
        ],
      });
      expect(
        await prisma.exportMigration.count({ where: { projectId: id } }),
      ).toBe(1);
      expect(
        await exports.record(id, { confirmed: ['field-removed:post-content'] }),
      ).toEqual([
        first,
        expect.objectContaining({ name: expect.stringMatching(/_update$/) }),
      ]);
    },
    EXPORT_TIMEOUT_MS,
  );

  it('answers 404 for an unknown project', async () => {
    await expect(exports.record(unknownId)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
