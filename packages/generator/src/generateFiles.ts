import { dockerFiles } from './dockerFiles';
import type { ProjectModel } from './parse';
import { serverFiles } from './serverFiles';
import type { GeneratedFile } from './types';

/**
 * Generates the files of the backend from the internal model.
 *
 * @remarks
 * For now: a minimal Express 5 server and the files that run it with Docker.
 * The Prisma schema comes with #30 and #31. Files are sorted by path, so the
 * same project always gives the same list.
 */
export function generateFiles(model: ProjectModel): GeneratedFile[] {
  const files = [...serverFiles(model.name), ...dockerFiles()];
  return files.sort((a, b) => (a.path < b.path ? -1 : 1));
}
