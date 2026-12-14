import { validate } from '@brume/generator/validate';
import { blogProject } from '@brume/shared/fixtures';
import { modelSchema, projectSchema } from '@brume/shared';
import { describe, expect, it } from 'vitest';
import {
  arrangeModelNodes,
  createModelNode,
  deriveModelNodes,
  nextModelPosition,
} from './nodeFactory';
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

  it('uses measured row heights for arrangement and subsequent models', () => {
    const nodes = deriveModelNodes({
      version: 1,
      name: 'Canvas',
      models: ['Alpha', 'Beta', 'Gamma', 'Delta'].map((name) => ({
        id: name.toLowerCase(),
        name,
        fields: [],
      })),
      relations: [],
      layout: {},
    }).map((node, index) =>
      index === 0 ? { ...node, measured: { width: 260, height: 460 } } : node,
    );
    const arranged = arrangeModelNodes(nodes);

    expect(arranged[3].position).toEqual({ x: 80, y: 588 });
    expect(nextModelPosition(nodes)).toEqual({ x: 440, y: 588 });
  });
});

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
});
