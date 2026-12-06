import { type GenerationIssue, validate } from '@brume/generator';
import { projectSchema } from '@brume/shared';
import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { type RiskyChanges, riskyChanges } from './changes.js';
import { compareProjects, type NeededValue } from './compare.js';
import {
  type ExportChoices,
  ExportRefusedError,
  nameMigrations,
  planExport,
  ProjectIssuesError,
  UnconfirmedChangesError,
} from './migrations.js';

/**
 * Longest time an export may hold its project: each `prisma migrate diff`
 * takes about a second.
 */
const EXPORT_TIMEOUT_MS = 120_000;

/** What the next export of a project changes on the existing rows. */
export interface ExportChanges extends RiskyChanges {
  /** When the project was last exported, or `null` before its first export. */
  exportedAt: Date | null;
  /** The fields whose existing rows need a value. */
  neededValues: NeededValue[];
  /** The changes the export refuses: the project must change first. */
  refusals: GenerationIssue[];
}

/**
 * Keeps the migration history of the exported projects (ADR-013).
 */
@Injectable()
export class ExportsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Lists what an export of the saved project would change on the rows of
   * its last export, without recording anything.
   *
   * @remarks
   * Before the first export, every list is empty: the database has no rows
   * yet. The builder shows the lists, then records the export with the
   * values and the confirmations of the user.
   *
   * @throws NotFoundException when no project has this id.
   * @throws UnprocessableEntityException with the issues, when the generator
   * refuses the project.
   */
  async changes(projectId: string): Promise<ExportChanges> {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      include: { lastExport: true },
    });
    if (!project) throw new NotFoundException(`Project ${projectId} not found`);

    const document = projectSchema.parse(project.document);
    const issues = validate(document);
    if (issues.length > 0) {
      throw unprocessable('The project cannot be generated', issues);
    }
    if (!project.lastExport) {
      return {
        exportedAt: null,
        dataLoss: [],
        warnings: [],
        neededValues: [],
        refusals: [],
      };
    }
    const previous = projectSchema.parse(project.lastExport.document);
    const { neededValues, refusals } = compareProjects(previous, document);
    return {
      exportedAt: project.lastExport.exportedAt,
      ...riskyChanges(previous, document),
      neededValues,
      refusals,
    };
  }

  /**
   * Records an export of the saved project: appends the migrations since the
   * last export to its history, and makes this export the last one.
   *
   * @remarks
   * Two exports of the same project run one after the other: the second one
   * waits for the lock on the project, then diffs from the first one.
   *
   * @param choices - The values for the existing rows, by field id, and the
   * ids of the changes that lose data the user confirmed (see
   * {@link ExportsService.changes}).
   * @returns Every migration of the project, oldest first: the
   * `prisma/migrations` folder of the export.
   * @throws NotFoundException when no project has this id.
   * @throws UnprocessableEntityException with the issues, when the generator
   * refuses the project, or when the migration cannot keep the existing rows.
   * @throws ConflictException with the changes, when a change that loses data
   * is not confirmed. Nothing is recorded.
   */
  async record(projectId: string, choices: ExportChoices = {}) {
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
          choices,
        ).catch((error: unknown) => {
          if (error instanceof ProjectIssuesError) {
            throw unprocessable(
              'The project cannot be generated',
              error.issues,
            );
          }
          if (error instanceof ExportRefusedError) {
            throw unprocessable(
              'The export cannot keep the existing rows',
              error.issues,
            );
          }
          if (error instanceof UnconfirmedChangesError) {
            throw new ConflictException({
              statusCode: 409,
              error: 'Conflict',
              message: 'Confirm the changes that lose data',
              changes: error.changes,
            });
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

function unprocessable(message: string, issues: GenerationIssue[]) {
  return new UnprocessableEntityException({
    statusCode: 422,
    error: 'Unprocessable Entity',
    message,
    issues,
  });
}
