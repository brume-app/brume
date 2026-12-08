import { blogProject } from '@brume/shared/fixtures';
import { modelSchema } from '@brume/shared';
import { describe, expect, it } from 'vitest';
import { createModelNode, deriveModelNodes } from './nodeFactory';
import { ProjectStore } from './projectStore';

describe('deriveModelNodes', () => {
  it('preserves fixture models in node data after loading the project store', () => {
    const store = new ProjectStore(blogProject);
    const nodes = deriveModelNodes(store.getSnapshot());

    expect(nodes.map((node) => node.data.model)).toEqual(blogProject.models);
  });

  it('keeps new and updated models in the shared exchange format', () => {
    const store = new ProjectStore();
    const model = createModelNode({ x: 0, y: 0 }, 'User');

    expect(modelSchema.parse(model)).toEqual(model);
    store.addModel(model, { x: 0, y: 0 });
    store.addField(model.id, {
      id: 'field-status',
      name: 'status',
      type: 'enum',
      enumValues: ['Draft', 'Published'],
      required: true,
      unique: false,
    });

    const updatedModel = store.getSnapshot().models[0];
    expect(modelSchema.parse(updatedModel)).toEqual(updatedModel);
    expect(updatedModel.fields.at(-1)).toMatchObject({
      type: 'enum',
      enumValues: ['Draft', 'Published'],
    });
  });
});
