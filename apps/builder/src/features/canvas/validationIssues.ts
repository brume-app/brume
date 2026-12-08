import { projectSchema, type Project } from '@brume/shared';
import { validate } from '@brume/generator/validate';

/** Validation messages grouped by their canvas model and relation ids. */
export type CanvasValidationIssues = {
  models: Map<string, string[]>;
  relations: Map<string, string[]>;
};

type ValidationIssue = {
  path: (string | number)[];
  message: string;
};

/**
 * Validates a project snapshot and maps issues back to canvas elements.
 *
 * Schema errors are shown directly. Generator validation runs only when the
 * snapshot matches the shared project format.
 *
 * @param project - Project snapshot to validate.
 * @returns Issues keyed by model and relation ids.
 */
export function collectCanvasValidationIssues(
  project: Project,
): CanvasValidationIssues {
  const parsed = projectSchema.safeParse(project);
  const issues: ValidationIssue[] = parsed.success
    ? validate(parsed.data)
    : parsed.error.issues.map(({ path, message }) => ({
        path: path.filter(
          (segment): segment is string | number => typeof segment !== 'symbol',
        ),
        message,
      }));
  const models = new Map<string, string[]>();
  const relations = new Map<string, string[]>();

  function addIssue(
    target: Map<string, string[]>,
    id: string,
    message: string,
  ) {
    const messages = target.get(id) ?? [];
    messages.push(message);
    target.set(id, messages);
  }

  for (const issue of issues) {
    const [section, index] = issue.path;
    if (section === 'models' && typeof index === 'number') {
      const model = project.models[index];
      if (model) addIssue(models, model.id, issue.message);
    } else if (section === 'relations' && typeof index === 'number') {
      const relation = project.relations[index];
      if (!relation) continue;

      addIssue(relations, relation.id, issue.message);
      const from = project.models.find((model) => model.id === relation.from);
      const to = project.models.find((model) => model.id === relation.to);
      if (from) addIssue(models, from.id, issue.message);
      if (to && to.id !== from?.id) addIssue(models, to.id, issue.message);
    }
  }

  return { models, relations };
}
