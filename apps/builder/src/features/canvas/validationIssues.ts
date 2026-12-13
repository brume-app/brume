import type { GenerationIssue } from '@brume/generator';

/** Validation messages grouped by the canvas items they affect. */
export type CanvasValidationTargets = {
  modelIssues: Map<string, string[]>;
  relationIssues: Map<string, string[]>;
};

/** Maps generator issue paths to model and relation indexes on the canvas. */
export function mapValidationIssuesToCanvas(
  issues: GenerationIssue[],
  models: readonly { id: string }[],
  relations: readonly { id: string; source: string; target: string }[],
): CanvasValidationTargets {
  const modelIssues = new Map<string, string[]>();
  const relationIssues = new Map<string, string[]>();

  function appendIssue(
    target: Map<string, string[]>,
    id: string,
    message: string,
  ) {
    target.set(id, [...(target.get(id) ?? []), message]);
  }

  for (const issue of issues) {
    const [section, index] = issue.path;
    if (typeof index !== 'number') continue;

    if (section === 'models') {
      const model = models[index];
      if (model) appendIssue(modelIssues, model.id, issue.message);
      continue;
    }

    if (section === 'relations') {
      const relation = relations[index];
      if (!relation) continue;

      appendIssue(relationIssues, relation.id, issue.message);
      for (const modelId of new Set([relation.source, relation.target])) {
        appendIssue(modelIssues, modelId, issue.message);
      }
    }
  }

  return { modelIssues, relationIssues };
}
