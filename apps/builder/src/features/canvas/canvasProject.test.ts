import { describe, expect, it } from 'vitest';
import { createCanvasProject } from './canvasProject';
import { createNewModelNode } from './modelFactory';
import type { RelationEdgeModel } from './RelationEdge';

describe('createCanvasProject', () => {
  it('maps model and relation state into the shared project shape', () => {
    const firstModel = createNewModelNode(1, { x: 80, y: 120 });
    const secondModel = createNewModelNode(2, { x: 420, y: 120 });
    firstModel.data.name = 'New model';
    secondModel.data.name = 'New model';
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
    expect(project.models[0].fields[0]).toMatchObject({
      name: 'name',
      type: 'string',
      required: false,
      unique: false,
    });
  });

  it('normalizes labels that cannot start a model identifier', () => {
    const model = createNewModelNode(1, { x: 0, y: 0 });
    model.data.name = '42 invalid name';

    expect(createCanvasProject([model], []).models[0].name).toBe(
      'Model42InvalidName',
    );
  });
});
