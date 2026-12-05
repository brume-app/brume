import { blogProject } from '@brume/shared/fixtures';
import { describe, expect, it } from 'vitest';
import { createModelNode, createNewModelNode } from './modelFactory';

describe('modelFactory', () => {
  it('keeps fixture model data unchanged in the React Flow node', () => {
    const model = blogProject.models[0];
    const node = createModelNode(model, { x: 120, y: 80 });

    expect(node.id).toBe(model.id);
    expect(node.position).toEqual({ x: 120, y: 80 });
    expect(node.data).toEqual(model);
  });

  it('creates new model data using the shared project shape', () => {
    const node = createNewModelNode(3, { x: 0, y: 0 });

    expect(node.data).toEqual({
      id: node.id,
      name: 'Model3',
      fields: [
        {
          id: expect.any(String),
          name: 'name',
          type: 'string',
          required: false,
          unique: false,
        },
      ],
    });
  });
});
