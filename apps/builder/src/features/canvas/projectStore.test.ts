import type { Field } from '@brume/shared';
import { describe, expect, it } from 'vitest';
import { ProjectStore } from './projectStore';

const testRelation = {
  id: 'relation-1',
  from: 'model-1',
  to: 'model-2',
  kind: 'one-to-many' as const,
};

function createStore() {
  return new ProjectStore({
    version: 1,
    name: 'Test',
    models: [],
    relations: [],
    layout: {},
  });
}

function createRelationStore(relations = [testRelation]) {
  return new ProjectStore({
    version: 1,
    name: 'Test',
    models: [
      { id: 'model-1', name: 'User', fields: [] },
      { id: 'model-2', name: 'Post', fields: [] },
    ],
    relations,
    layout: {},
  });
}

describe('ProjectStore', () => {
  it('adds, updates and deletes a model', () => {
    const store = createStore();
    const model = {
      id: 'model-1',
      name: 'User',
      fields: [],
    };

    store.addModel(model, { x: 10, y: 20 });
    expect(store.getSnapshot().models).toHaveLength(1);

    store.updateModel('model-1', { name: 'Account' });
    expect(store.getSnapshot().models[0].name).toBe('Account');

    store.deleteModel('model-1');
    expect(store.getSnapshot().models).toHaveLength(0);
  });

  it('adds and removes fields', () => {
    const store = createStore();
    store.addModel({ id: 'model-1', name: 'User', fields: [] }, { x: 0, y: 0 });

    store.addField('model-1', {
      id: 'field-1',
      name: 'email',
      type: 'string',
      required: true,
      unique: true,
    });
    expect(store.getSnapshot().models[0].fields).toHaveLength(1);

    store.updateField('model-1', 'field-1', { name: 'address' });
    expect(store.getSnapshot().models[0].fields[0].name).toBe('address');

    store.removeField('model-1', 'field-1');
    expect(store.getSnapshot().models[0].fields).toHaveLength(0);
  });

  it('round-trips validation rules and soft-delete through the project store', () => {
    const stringField: Field = {
      id: 'field-name',
      name: 'name',
      type: 'string',
      required: false,
      unique: false,
      validation: { minLength: 2, maxLength: 20, pattern: '^[a-z]+$' },
    };
    const store = new ProjectStore({
      version: 1,
      name: 'Test',
      models: [
        {
          id: 'model-1',
          name: 'User',
          fields: [stringField],
          softDelete: false,
        },
      ],
      relations: [],
      layout: {},
    });

    expect(store.getSnapshot().models[0]).toMatchObject({
      fields: [stringField],
      softDelete: false,
    });

    store.updateModel('model-1', { softDelete: true });
    store.updateField('model-1', 'field-name', {
      type: 'number',
    } as Partial<Field>);

    expect(store.getSnapshot().models[0].softDelete).toBe(true);
    expect(store.getSnapshot().models[0].fields[0]).not.toHaveProperty(
      'validation',
    );

    store.undo();
    expect(store.getSnapshot().models[0].fields[0]).toEqual(stringField);
  });

  it('undoes and redoes document changes', () => {
    const store = createStore();
    store.addModel({ id: 'model-1', name: 'User', fields: [] }, { x: 0, y: 0 });

    expect(store.canUndo()).toBe(true);
    store.undo();
    expect(store.getSnapshot().models).toHaveLength(0);

    expect(store.canRedo()).toBe(true);
    store.redo();
    expect(store.getSnapshot().models).toHaveLength(1);
  });

  it('keeps quick model additions in separate undo steps', () => {
    const store = createStore();
    store.addModel({ id: 'model-1', name: 'User', fields: [] }, { x: 0, y: 0 });
    store.addModel(
      { id: 'model-2', name: 'Post', fields: [] },
      { x: 100, y: 0 },
    );

    store.undo();

    expect(store.getSnapshot().models).toEqual([
      { id: 'model-1', name: 'User', fields: [] },
    ]);
    expect(store.getSnapshot().layout).toEqual({ 'model-1': { x: 0, y: 0 } });
  });

  it('stores final model positions as an undoable layout change', () => {
    const store = new ProjectStore({
      version: 1,
      name: 'Test',
      models: [{ id: 'model-1', name: 'User', fields: [] }],
      relations: [],
      layout: { 'model-1': { x: 0, y: 0 } },
    });
    store.updateLayouts({ 'model-1': { x: 120, y: 80 } });

    expect(store.getSnapshot().layout['model-1']).toEqual({ x: 120, y: 80 });

    store.undo();
    expect(store.getSnapshot().layout['model-1']).toEqual({ x: 0, y: 0 });
  });

  it('groups keyboard layout updates into one undo step', () => {
    const store = new ProjectStore({
      version: 1,
      name: 'Test',
      models: [{ id: 'model-1', name: 'User', fields: [] }],
      relations: [],
      layout: { 'model-1': { x: 0, y: 0 } },
    });

    store.updateLayouts({ 'model-1': { x: 5, y: 0 } }, false);
    store.updateLayouts({ 'model-1': { x: 10, y: 0 } }, false);
    store.updateLayouts({ 'model-1': { x: 10, y: 5 } }, false);

    store.undo();

    expect(store.getSnapshot().layout['model-1']).toEqual({ x: 0, y: 0 });
  });

  it('keeps quick layout changes in separate undo steps', () => {
    const store = new ProjectStore({
      version: 1,
      name: 'Test',
      models: [{ id: 'model-1', name: 'User', fields: [] }],
      relations: [],
      layout: { 'model-1': { x: 0, y: 0 } },
    });

    store.updateLayouts({ 'model-1': { x: 100, y: 50 } });
    store.updateLayouts({ 'model-1': { x: 200, y: 100 } });

    store.undo();

    expect(store.getSnapshot().layout['model-1']).toEqual({ x: 100, y: 50 });
  });

  it('adds a relation', () => {
    const store = createRelationStore([]);

    store.addRelation(testRelation);

    expect(store.getSnapshot().relations).toEqual([testRelation]);
  });

  it('updates a relation kind', () => {
    const store = createRelationStore();

    store.updateRelation('relation-1', 'many-to-many');

    expect(store.getSnapshot().relations).toEqual([
      { ...testRelation, kind: 'many-to-many' },
    ]);
  });

  it('deletes a relation', () => {
    const store = createRelationStore();

    store.deleteRelation('relation-1');

    expect(store.getSnapshot().relations).toEqual([]);
  });

  it('deletes layout and relations with their model', () => {
    const store = new ProjectStore({
      version: 1,
      name: 'Test',
      models: [
        { id: 'model-1', name: 'User', fields: [] },
        { id: 'model-2', name: 'Post', fields: [] },
      ],
      relations: [
        {
          id: 'relation-1',
          from: 'model-1',
          to: 'model-2',
          kind: 'one-to-many',
        },
      ],
      layout: {
        'model-1': { x: 0, y: 0 },
        'model-2': { x: 100, y: 0 },
      },
    });

    store.deleteModel('model-1');
    expect(store.getSnapshot().layout['model-1']).toBeUndefined();
    expect(store.getSnapshot().relations).toHaveLength(0);
  });

  it('undoes deleting a model together with its connected relations', () => {
    const store = createRelationStore();

    store.deleteModel('model-1');
    store.undo();

    expect(store.getSnapshot().models).toHaveLength(2);
    expect(store.getSnapshot().relations).toEqual([testRelation]);
  });

  it('deletes multiple models and relations as one undo step', () => {
    const store = new ProjectStore({
      version: 1,
      name: 'Test',
      models: [
        { id: 'model-1', name: 'User', fields: [] },
        { id: 'model-2', name: 'Post', fields: [] },
        { id: 'model-3', name: 'Comment', fields: [] },
        { id: 'model-4', name: 'Tag', fields: [] },
      ],
      relations: [
        {
          id: 'relation-1',
          from: 'model-1',
          to: 'model-2',
          kind: 'one-to-many',
        },
        {
          id: 'relation-2',
          from: 'model-3',
          to: 'model-4',
          kind: 'one-to-many',
        },
      ],
      layout: {
        'model-1': { x: 0, y: 0 },
        'model-2': { x: 100, y: 0 },
      },
    });

    store.deleteModelsAndRelations(['model-1', 'model-2'], ['relation-2']);

    expect(store.getSnapshot().models.map((model) => model.id)).toEqual([
      'model-3',
      'model-4',
    ]);
    expect(store.getSnapshot().relations).toEqual([]);
    expect(store.getSnapshot().layout).toEqual({});

    store.undo();

    expect(store.getSnapshot().models.map((model) => model.id)).toEqual([
      'model-1',
      'model-2',
      'model-3',
      'model-4',
    ]);
    expect(store.getSnapshot().relations).toHaveLength(2);
    expect(store.getSnapshot().layout).toEqual({
      'model-1': { x: 0, y: 0 },
      'model-2': { x: 100, y: 0 },
    });
  });

  it('loads a project outside undo history', () => {
    const store = createStore();
    store.load({
      version: 1,
      name: 'Loaded',
      models: [{ id: 'model-1', name: 'Loaded model', fields: [] }],
      relations: [],
      layout: { 'model-1': { x: 30, y: 40 } },
    });

    expect(store.canUndo()).toBe(false);
    expect(store.getSnapshot().name).toBe('Loaded');
  });
});
