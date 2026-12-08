import { dockerFiles } from './dockerFiles.js';
import type { ProjectModel } from './parse.js';
import { PRISMA_CONFIG } from './prismaConfig.js';
import { prismaSchema } from './prismaSchema.js';
import { serverFiles } from './serverFiles.js';
import type { GeneratedFile } from './types.js';

/**
 * Generates the files of the backend from the internal model.
 *
 * @remarks
 * For now: the Prisma schema (`prisma/schema.prisma`) and the Prisma config
 * that points it to the database (`prisma.config.ts`), a minimal Express 5
 * server, and the files that run it with Docker. Files are sorted by path, so
 * the same project always gives the same list.
 */
export function generateFiles(model: ProjectModel): GeneratedFile[] {
  const files: GeneratedFile[] = [
    { path: 'prisma/schema.prisma', content: prismaSchema(model) },
    { path: 'prisma.config.ts', content: PRISMA_CONFIG },
    ...serverFiles(model.name),
    ...dockerFiles(),
  ];
  return files.sort((a, b) => (a.path < b.path ? -1 : 1));
}
