import { validate } from '@brume/generator/validate';
import { projectSchema } from '@brume/shared';
import { describe, expect, it } from 'vitest';
import { createModelNode } from './nodeFactory';

describe('createModelNode', () => {
  it('creates a model without the generator-owned id field', () => {
    const model = createModelNode({ x: 80, y: 120 }, 'NewModel');

    expect(model.fields).toEqual([expect.objectContaining({ name: 'name' })]);
    expect(model.fields).not.toContainEqual(
      expect.objectContaining({ name: 'id' }),
    );
  });

  it('passes the real generator duplicate-name check', () => {
    const firstModel = createModelNode({ x: 80, y: 120 }, 'NewModel');
    const secondModel = createModelNode({ x: 420, y: 120 }, 'NewModel');
    const project = {
      version: 1 as const,
      name: 'Canvas',
      models: [firstModel, secondModel],
      relations: [],
      layout: {
        [firstModel.id]: { x: 80, y: 120 },
        [secondModel.id]: { x: 420, y: 120 },
      },
    };

    const parsed = projectSchema.safeParse(project);
    expect(parsed.success).toBe(true);

    if (!parsed.success) return;
    expect(validate(parsed.data)).toContainEqual(
      expect.objectContaining({ path: ['models', 1, 'name'] }),
    );
  });

  it('chooses an unused default model name', () => {
    const model = createModelNode({ x: 80, y: 120 }, 'NewModel', [
      'NewModel',
      'NewModel2',
    ]);

    expect(model.name).toBe('NewModel3');
  });
});
