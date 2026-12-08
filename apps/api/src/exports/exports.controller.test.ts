import 'reflect-metadata';
import type { Project } from '@brume/shared';
import { blogProject } from '@brume/shared/fixtures';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../app.module.js';
import { configureApp } from '../app.setup.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ExportsService } from './exports.service.js';

/** An export runs `prisma migrate diff` about once per second. */
const EXPORT_TIMEOUT_MS = 60_000;

const unknownId = '01a1a000-0000-7000-8000-000000000000';

describe('GET /projects/:id/export/changes', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  const createdIds: string[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    // Deleting a project deletes its export and its migrations.
    await prisma.project.deleteMany({ where: { id: { in: createdIds } } });
    await app.close();
  });

  async function saved(document: Project) {
    const { id } = await prisma.project.create({
      data: { name: document.name, document },
    });
    createdIds.push(id);
    return id;
  }

  const changes = (id: string) =>
    request(app.getHttpServer()).get(`/projects/${id}/export/changes`);

  it('finds no change before the first export', async () => {
    const id = await saved(blogProject);

    const response = await changes(id).expect(200);

    expect(response.body).toEqual({
      exportedAt: null,
      dataLoss: [],
      warnings: [],
      neededValues: [],
      refusals: [],
    });
  });

  it(
    'lists the changes since the last export, and records nothing',
    async () => {
      const id = await saved(blogProject);
      await app.get(ExportsService).record(id);
      const project = structuredClone(blogProject);
      const [user, post] = project.models;
      post.fields.splice(1, 1);
      post.fields[0].unique = true;
      user.fields.push({
        id: 'user-nickname',
        name: 'nickname',
        type: 'string',
        required: true,
        unique: false,
      });
      user.fields.push({
        id: 'user-handle',
        name: 'handle',
        type: 'string',
        required: true,
        unique: true,
      });
      await prisma.project.update({
        where: { id },
        data: { document: project },
      });

      const response = await changes(id).expect(200);

      expect(response.body).toEqual({
        exportedAt: expect.any(String),
        dataLoss: [
          expect.objectContaining({ id: 'field-removed:post-content' }),
        ],
        warnings: [expect.objectContaining({ id: 'unique-added:post-title' })],
        neededValues: [
          {
            modelId: 'user',
            fieldId: 'user-nickname',
            path: ['models', 0, 'fields', 2],
            reason: 'new-field',
          },
        ],
        refusals: [
          {
            path: ['models', 0, 'fields', 3],
            message: expect.stringMatching(/^A new unique field/),
          },
        ],
      });
      expect(
        await prisma.exportMigration.count({ where: { projectId: id } }),
      ).toBe(1);
    },
    EXPORT_TIMEOUT_MS,
  );

  it('answers 422 with the issues when the generator refuses the project', async () => {
    const twoUsers = structuredClone(blogProject);
    twoUsers.models[1].name = 'User';
    const id = await saved(twoUsers);

    const response = await changes(id).expect(422);

    expect(response.body).toMatchObject({
      message: 'The project cannot be generated',
      issues: expect.arrayContaining([
        expect.objectContaining({ path: ['models', 1, 'name'] }),
      ]),
    });
  });

  it('answers 404 for an unknown project', async () => {
    await changes(unknownId).expect(404);
  });

  it('answers 400 for an id that is not a UUID', async () => {
    await changes('not-a-uuid').expect(400);
  });
});
