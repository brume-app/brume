import { blogProject } from '@brume/shared/fixtures';
import { modelSchema } from '@brume/shared';
import { describe, expect, it } from 'vitest';
import {
  arrangeModelNodes,
  createModelNode,
  deriveCanvasNodes,
  deriveModelNodes,
  nextModelPosition,
  prunePointerDraggingNodeIds,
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

describe('deriveCanvasNodes', () => {
  it('keeps a dragged position while adopting a newer project snapshot', () => {
    const store = new ProjectStore({
      version: 1,
      name: 'Canvas',
      models: [{ id: 'model-1', name: 'Original', fields: [] }],
      relations: [],
      layout: { 'model-1': { x: 80, y: 80 } },
    });
    store.updateModel('model-1', { name: 'Renamed' });
    const projectNodes = deriveModelNodes(store.getSnapshot());
    const nodes = deriveCanvasNodes(
      projectNodes,
      new Map([['model-1', { x: 300, y: 240 }]]),
      new Set(['model-1']),
      new Map(),
    );

    expect(nodes[0].position).toEqual({ x: 300, y: 240 });
    expect(nodes[0].data.model.name).toBe('Renamed');
    expect(nodes[0].selected).toBe(true);
  });
});

describe('prunePointerDraggingNodeIds', () => {
  it('forgets removed models so a later redo does not restore stale drag state', () => {
    const pointerDraggingNodeIds = new Set(['model-1']);

    prunePointerDraggingNodeIds(pointerDraggingNodeIds, []);
    expect(pointerDraggingNodeIds.has('model-1')).toBe(false);

    const restoredNode = deriveModelNodes({
      version: 1,
      name: 'Canvas',
      models: [{ id: 'model-1', name: 'Restored', fields: [] }],
      relations: [],
      layout: {},
    });
    prunePointerDraggingNodeIds(pointerDraggingNodeIds, restoredNode);
    expect(pointerDraggingNodeIds.has('model-1')).toBe(false);
  });
});
