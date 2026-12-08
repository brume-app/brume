import { describe, expect, it } from 'vitest';
import { collectCanvasValidationIssues } from './validationIssues';

const baseProject = {
  version: 1 as const,
  name: 'Canvas',
  models: [
    { id: 'model-1', name: 'User', fields: [] },
    { id: 'model-2', name: 'Post', fields: [] },
  ],
  relations: [],
  layout: {},
};

describe('collectCanvasValidationIssues', () => {
  it('maps shared-schema issues to the affected model', () => {
    const result = collectCanvasValidationIssues({
      ...baseProject,
      models: [{ ...baseProject.models[0], name: 'Invalid model name' }],
    });

    expect(result.models.get('model-1')).toEqual([
      'Invalid string: must match pattern /^[A-Za-z][A-Za-z0-9_]*$/',
    ]);
    expect(result.relations.size).toBe(0);
  });

  it('maps generator relation issues to the relation and both endpoint models', () => {
    const result = collectCanvasValidationIssues({
      ...baseProject,
      relations: [
        {
          id: 'relation-1',
          from: 'model-1',
          to: 'model-2',
          kind: 'one-to-many',
        },
        {
          id: 'relation-2',
          from: 'model-2',
          to: 'model-1',
          kind: 'many-to-many',
        },
      ],
    });

    expect(result.relations.size).toBeGreaterThan(0);
    expect(result.models.has('model-1')).toBe(true);
    expect(result.models.has('model-2')).toBe(true);
  });
});
