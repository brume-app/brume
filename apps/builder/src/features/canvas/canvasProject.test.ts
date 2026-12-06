import { validate } from '@brume/generator/validate';
import { projectSchema } from '@brume/shared';
import { describe, expect, it } from 'vitest';
import { createModelNode } from './nodeFactory';
import { createCanvasProject } from './canvasProject';
import type { RelationEdgeModel } from './RelationEdge';

describe('createCanvasProject', () => {
  it('maps model and relation state into the shared project shape', () => {
    const firstModel = createModelNode({ x: 80, y: 120 }, 'New model');
    const secondModel = createModelNode({ x: 420, y: 120 }, 'New model');
    const relation: RelationEdgeModel = {
      id: 'relation-1',
      source: firstModel.id,
      target: secondModel.id,
      type: 'relation',
      data: { kind: 'many-to-many' },
    };

    const project = createCanvasProject([firstModel, secondModel], [relation]);

    expect(project.models).toEqual([
      expect.objectContaining({ id: firstModel.id, name: 'NewModel' }),
      expect.objectContaining({ id: secondModel.id, name: 'NewModel' }),
    ]);
    expect(project.relations).toEqual([
      {
        id: 'relation-1',
        from: firstModel.id,
        to: secondModel.id,
        kind: 'many-to-many',
      },
    ]);
    expect(project.layout).toEqual({
      [firstModel.id]: { x: 80, y: 120 },
      [secondModel.id]: { x: 420, y: 120 },
    });
    expect(project.models[0].fields).not.toContainEqual(
      expect.objectContaining({ name: 'id' }),
    );
  });

  it('passes the real generator duplicate-name check', () => {
    const firstModel = createModelNode({ x: 80, y: 120 }, 'New model');
    const secondModel = createModelNode({ x: 420, y: 120 }, 'New model');
    const project = createCanvasProject([firstModel, secondModel], []);

    const parsed = projectSchema.safeParse(project);
    expect(parsed.success).toBe(true);

    if (!parsed.success) return;
    expect(validate(parsed.data)).toContainEqual(
      expect.objectContaining({ path: ['models', 1, 'name'] }),
    );
  });

  it('normalizes labels that cannot start a model identifier', () => {
    const model = createModelNode({ x: 0, y: 0 }, '42 invalid name');

    expect(createCanvasProject([model], []).models[0].name).toBe(
      'Model42InvalidName',
    );
  });
});
