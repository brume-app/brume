import { projectSchema } from '@brume/shared';
import {
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  ExportRefusedError,
  nameMigrations,
  planExport,
  ProjectIssuesError,
} from './migrations.js';

/**
 * Longest time an export may hold its project: each `prisma migrate diff`
 * takes about a second.
 */
const EXPORT_TIMEOUT_MS = 120_000;

/**
 * Keeps the migration history of the exported projects (ADR-013).
 */
@Injectable()
export class ExportsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Records an export of the saved project: appends the migrations since the
   * last export to its history, and makes this export the last one.
   *
   * @remarks
   * Two exports of the same project run one after the other: the second one
   * waits for the lock on the project, then diffs from the first one.
   *
   * @param values - The value of the existing rows for each field that needs
   * one, by field id.
   * @returns Every migration of the project, oldest first: the
   * `prisma/migrations` folder of the export.
   * @throws NotFoundException when no project has this id.
   * @throws UnprocessableEntityException with the issues, when the generator
   * refuses the project, or when the migration cannot keep the existing rows.
   * Nothing is recorded.
   */
  async record(
    projectId: string,
    values: Readonly<Record<string, unknown>> = {},
  ) {
    return this.prisma.$transaction(
      async (tx) => {
        const locked = await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM "Project" WHERE id = ${projectId}::uuid FOR UPDATE`;
        if (locked.length === 0) {
          throw new NotFoundException(`Project ${projectId} not found`);
        }
        const project = await tx.project.findUniqueOrThrow({
          where: { id: projectId },
          include: { lastExport: true },
        });
        const last = await tx.exportMigration.findFirst({
          where: { projectId },
          orderBy: { name: 'desc' },
          select: { name: true },
        });

        const document = projectSchema.parse(project.document);
        const previous = project.lastExport && {
          document: projectSchema.parse(project.lastExport.document),
          schema: project.lastExport.schema,
        };
        const plan = await planExport(
          previous ?? undefined,
          document,
          values,
        ).catch((error: unknown) => {
          if (error instanceof ProjectIssuesError) {
            throw unprocessable('The project cannot be generated', error);
          }
          if (error instanceof ExportRefusedError) {
            throw unprocessable(
              'The export cannot keep the existing rows',
              error,
            );
          }
          throw error;
        });

        const names = nameMigrations(
          plan.migrations.map(({ label }) => label),
          new Date(),
          last?.name,
        );
        await tx.exportMigration.createMany({
          data: plan.migrations.map(({ sql }, index) => ({
            projectId,
            name: names[index],
            sql,
          })),
        });
        await tx.projectExport.upsert({
          where: { projectId },
          create: { projectId, document, schema: plan.schema },
          update: { document, schema: plan.schema },
        });
        return tx.exportMigration.findMany({
          where: { projectId },
          orderBy: { name: 'asc' },
          select: { name: true, sql: true },
        });
      },
      { timeout: EXPORT_TIMEOUT_MS },
    );
  }
}

function unprocessable(
  message: string,
  { issues }: ProjectIssuesError | ExportRefusedError,
) {
  return new UnprocessableEntityException({
    statusCode: 422,
    error: 'Unprocessable Entity',
    message,
    issues,
  });
}
