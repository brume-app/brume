import { validate } from '@brume/generator/validate';
import type { GenerationIssue } from '@brume/generator';
import { projectSchema } from '@brume/shared';

/** Validation messages grouped by the canvas items they affect. */
export type CanvasValidationTargets = {
  modelIssues: Map<string, string[]>;
  relationIssues: Map<string, string[]>;
  projectIssues: string[];
};

/** Keeps the last generator feedback visible while the project schema is invalid. */
export function collectProjectValidationIssues(
  project: unknown,
  previousGeneratorIssues: GenerationIssue[],
) {
  const parsed = projectSchema.safeParse(project);
  if (parsed.success) {
    const generatorIssues = validate(parsed.data);
    return { issues: generatorIssues, generatorIssues };
  }

  const schemaIssues = parsed.error.issues.map((issue) => ({
    path: issue.path.filter(
      (segment): segment is string | number =>
        typeof segment === 'string' || typeof segment === 'number',
    ),
    message: issue.message,
  }));
  return {
    issues: [...schemaIssues, ...previousGeneratorIssues],
    generatorIssues: previousGeneratorIssues,
  };
}

/** Maps generator issue paths to model and relation indexes on the canvas. */
export function mapValidationIssuesToCanvas(
  issues: GenerationIssue[],
  models: readonly { id: string }[],
  relations: readonly { id: string; source: string; target: string }[],
): CanvasValidationTargets {
  const modelIssues = new Map<string, string[]>();
  const relationIssues = new Map<string, string[]>();
  const projectIssues: string[] = [];

  function appendIssue(
    target: Map<string, string[]>,
    id: string,
    message: string,
  ) {
    target.set(id, [...(target.get(id) ?? []), message]);
  }

  for (const issue of issues) {
    const [section, index] = issue.path;
    if (typeof index !== 'number') {
      projectIssues.push(issue.message);
      continue;
    }

    if (section === 'models') {
      const model = models[index];
      if (model) appendIssue(modelIssues, model.id, issue.message);
      else projectIssues.push(issue.message);
      continue;
    }

    if (section === 'relations') {
      const relation = relations[index];
      if (!relation) {
        projectIssues.push(issue.message);
        continue;
      }

      appendIssue(relationIssues, relation.id, issue.message);
      for (const modelId of new Set([relation.source, relation.target])) {
        appendIssue(modelIssues, modelId, issue.message);
      }
      continue;
    }

    projectIssues.push(issue.message);
  }

  return { modelIssues, relationIssues, projectIssues };
}
