import { describe, expect, it } from 'vitest';
import {
  collectProjectValidationIssues,
  mapValidationIssuesToCanvas,
} from './validationIssues';

describe('mapValidationIssuesToCanvas', () => {
  const models = [{ id: 'model-1' }, { id: 'model-2' }];
  const relations = [
    { id: 'relation-1', source: 'model-1', target: 'model-2' },
  ];

  it('maps model errors to the indexed model', () => {
    const result = mapValidationIssuesToCanvas(
      [{ path: ['models', 1, 'name'], message: 'Duplicate model name' }],
      models,
      relations,
    );

    expect(result.modelIssues.get('model-2')).toEqual(['Duplicate model name']);
    expect(result.relationIssues.size).toBe(0);
  });

  it('maps relation errors to the edge and both endpoint models', () => {
    const result = mapValidationIssuesToCanvas(
      [{ path: ['relations', 0, 'to'], message: 'Unknown model' }],
      models,
      relations,
    );

    expect(result.relationIssues.get('relation-1')).toEqual(['Unknown model']);
    expect(result.modelIssues.get('model-1')).toEqual(['Unknown model']);
    expect(result.modelIssues.get('model-2')).toEqual(['Unknown model']);
  });

  it('ignores paths that do not resolve to a canvas item', () => {
    const result = mapValidationIssuesToCanvas(
      [
        { path: ['models', 9, 'name'], message: 'Missing model' },
        { path: ['layout', 'model-1'], message: 'Invalid layout' },
      ],
      models,
      relations,
    );

    expect(result.modelIssues.size).toBe(0);
    expect(result.relationIssues.size).toBe(0);
    expect(result.projectIssues).toEqual(['Missing model', 'Invalid layout']);
  });

  it('keeps generator feedback when a schema error appears elsewhere', () => {
    const validProject = {
      version: 1 as const,
      name: 'Project',
      models: [
        { id: 'model-1', name: 'Duplicate', fields: [] },
        { id: 'model-2', name: 'Duplicate', fields: [] },
      ],
      relations: [],
      layout: {},
    };
    const validResult = collectProjectValidationIssues(validProject, []);
    expect(validResult.generatorIssues).toContainEqual(
      expect.objectContaining({ path: ['models', 1, 'name'] }),
    );

    const invalidProject = {
      ...validProject,
      models: [
        validProject.models[0],
        {
          ...validProject.models[1],
          fields: [
            {
              id: 'field-1',
              name: 'Invalid field name',
              type: 'string',
              required: false,
              unique: false,
            },
          ],
        },
      ],
    };
    const invalidResult = collectProjectValidationIssues(
      invalidProject,
      validResult.generatorIssues,
    );

    expect(invalidResult.issues).toContainEqual(
      expect.objectContaining({ path: ['models', 1, 'fields', 0, 'name'] }),
    );
    expect(invalidResult.issues).toContainEqual(
      expect.objectContaining({ path: ['models', 1, 'name'] }),
    );
  });
});
