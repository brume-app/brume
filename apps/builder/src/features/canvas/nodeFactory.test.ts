import { blogProject, shopProject } from '@brume/shared/fixtures';
import { modelSchema } from '@brume/shared';
import { describe, expect, it } from 'vitest';
import {
  arrangeModelNodes,
  createModelNode,
  deriveModelNodes,
  nextModelPosition,
} from './nodeFactory';
import { ProjectStore } from './projectStore';

describe('deriveModelNodes', () => {
  it.each([blogProject, shopProject])(
    'preserves $name models in node data after loading the project store',
    (project) => {
      const store = new ProjectStore(project);
      const nodes = deriveModelNodes(store.getSnapshot());

      expect(nodes.map((node) => node.data.model)).toEqual(project.models);
    },
  );

  it('uses the default position only for models without a layout entry', () => {
    const layout = { ...blogProject.layout };
    delete layout.post;

    const nodes = deriveModelNodes({ ...blogProject, layout });

    expect(nodes.find((node) => node.id === 'post')?.position).toEqual({
      x: 80,
      y: 80,
    });
    expect(nodes.find((node) => node.id === 'user')?.position).toEqual(
      layout.user,
    );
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
