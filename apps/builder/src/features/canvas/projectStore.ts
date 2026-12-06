import type {
  Field,
  FieldType,
  Model,
  Position,
  Project,
  Relation,
  RelationKind,
} from '@brume/shared';
import * as Y from 'yjs';

export type ProjectSnapshot = Project;

export class ProjectStore {
  readonly doc = new Y.Doc();
  readonly meta: Y.Map<unknown>;
  readonly models: Y.Array<Y.Map<unknown>>;
  readonly relations: Y.Array<Y.Map<unknown>>;
  readonly layout: Y.Map<Position>;
  readonly undoManager: Y.UndoManager;

  private listeners = new Set<() => void>();
  private snapshot: ProjectSnapshot;
  private readonly networkOrigin = Symbol('network');

  constructor(
    initialProject: Project = {
      version: 1,
      name: 'Untitled project',
      models: [],
      relations: [],
      layout: {},
    },
  ) {
    this.meta = this.doc.getMap('meta');
    this.models = this.doc.getArray('models');
    this.relations = this.doc.getArray('relations');
    this.layout = this.doc.getMap('layout');
    this.undoManager = new Y.UndoManager(
      [this.meta, this.models, this.relations, this.layout],
      { trackedOrigins: new Set([null]) },
    );
    this.load(initialProject);
    this.undoManager.clear();
    this.snapshot = this.buildSnapshot();

    this.doc.on('afterTransaction', () => {
      this.snapshot = this.buildSnapshot();
      this.emit();
    });
    this.undoManager.on('stack-item-added', this.emit);
    this.undoManager.on('stack-item-popped', this.emit);
    this.undoManager.on('stack-cleared', this.emit);
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = () => this.snapshot;

  canUndo = () => this.undoManager.undoStack.length > 0;
  canRedo = () => this.undoManager.redoStack.length > 0;

  undo = () => this.undoManager.undo();
  redo = () => this.undoManager.redo();

  load(project: Project) {
    this.doc.transact(() => {
      this.meta.set('version', project.version);
      this.meta.set('name', project.name);
      this.models.delete(0, this.models.length);
      this.relations.delete(0, this.relations.length);
      this.layout.clear();

      for (const model of project.models) {
        this.models.push([this.modelToMap(model)]);
      }
      for (const relation of project.relations) {
        this.relations.push([this.relationToMap(relation)]);
      }
      for (const [modelId, position] of Object.entries(project.layout)) {
        this.layout.set(modelId, position);
      }
    }, this.networkOrigin);
    this.undoManager.clear();
  }

  addModel(model: Model, position: Position) {
    this.doc.transact(() => {
      this.models.push([this.modelToMap(model)]);
      this.layout.set(model.id, position);
    });
  }

  deleteModel(modelId: string) {
    this.doc.transact(() => {
      const index = this.findModelIndex(modelId);
      if (index !== -1) {
        this.models.delete(index, 1);
      }
      this.layout.delete(modelId);
      for (let index = this.relations.length - 1; index >= 0; index -= 1) {
        const relation = this.relations.get(index);
        if (
          relation?.get('from') === modelId ||
          relation?.get('to') === modelId
        ) {
          this.relations.delete(index, 1);
        }
      }
    });
  }

  updateModel(modelId: string, changes: Partial<Pick<Model, 'name'>>) {
    this.doc.transact(() => {
      const model = this.findModel(modelId);
      if (!model) return;
      if (changes.name !== undefined) model.set('name', changes.name);
    });
  }

  addField(modelId: string, field: Field) {
    this.doc.transact(() => {
      const model = this.findModel(modelId);
      const fields = model?.get('fields') as
        Y.Array<Y.Map<unknown>> | undefined;
      fields?.push([this.fieldToMap(field)]);
    });
  }

  updateField(modelId: string, fieldId: string, changes: Partial<Field>) {
    this.doc.transact(() => {
      const model = this.findModel(modelId);
      const fields = model?.get('fields') as
        Y.Array<Y.Map<unknown>> | undefined;
      if (!fields) return;

      for (let index = 0; index < fields.length; index += 1) {
        const field = fields.get(index);
        if (field?.get('id') !== fieldId) continue;

        for (const [key, value] of Object.entries(changes)) {
          if (key === 'type') continue;
          if (value === undefined) field.delete(key);
          else field.set(key, value);
        }

        if (changes.type !== undefined) {
          field.set('type', changes.type);
          if (changes.type !== 'enum') field.delete('enumValues');
          if ('defaultValue' in changes) {
            if (changes.defaultValue === undefined)
              field.delete('defaultValue');
            else field.set('defaultValue', changes.defaultValue);
          } else {
            field.delete('defaultValue');
          }
        }
        break;
      }
    });
  }

  removeField(modelId: string, fieldId: string) {
    this.doc.transact(() => {
      const model = this.findModel(modelId);
      const fields = model?.get('fields') as
        Y.Array<Y.Map<unknown>> | undefined;
      if (!fields) return;
      for (let index = 0; index < fields.length; index += 1) {
        if (fields.get(index)?.get('id') === fieldId) {
          fields.delete(index, 1);
          break;
        }
      }
    });
  }

  addRelation(relation: Relation) {
    this.doc.transact(() => {
      this.relations.push([this.relationToMap(relation)]);
    });
  }

  updateRelation(relationId: string, kind: RelationKind) {
    this.doc.transact(() => {
      for (let index = 0; index < this.relations.length; index += 1) {
        const relation = this.relations.get(index);
        if (relation?.get('id') === relationId) {
          relation.set('kind', kind);
          break;
        }
      }
    });
  }

  deleteRelation(relationId: string) {
    this.doc.transact(() => {
      for (let index = 0; index < this.relations.length; index += 1) {
        if (this.relations.get(index)?.get('id') === relationId) {
          this.relations.delete(index, 1);
          break;
        }
      }
    });
  }

  updateLayouts(layout: Record<string, Position>) {
    this.undoManager.stopCapturing();
    this.doc.transact(() => {
      for (const [modelId, position] of Object.entries(layout)) {
        const current = this.layout.get(modelId);
        if (current?.x !== position.x || current?.y !== position.y) {
          this.layout.set(modelId, position);
        }
      }
    });
    this.undoManager.stopCapturing();
  }

  private emit = () => {
    this.snapshot = this.buildSnapshot();
    for (const listener of this.listeners) listener();
  };

  private findModel(modelId: string) {
    return this.models.toArray().find((model) => model.get('id') === modelId);
  }

  private findModelIndex(modelId: string) {
    return this.models
      .toArray()
      .findIndex((model) => model.get('id') === modelId);
  }

  private modelToMap(model: Model) {
    const map = new Y.Map<unknown>();
    map.set('id', model.id);
    map.set('name', model.name);
    const fields = new Y.Array<Y.Map<unknown>>();
    fields.push(model.fields.map((field) => this.fieldToMap(field)));
    map.set('fields', fields);
    return map;
  }

  private fieldToMap(field: Field) {
    const map = new Y.Map<unknown>();
    map.set('id', field.id);
    map.set('name', field.name);
    map.set('type', field.type);
    map.set('required', field.required);
    map.set('unique', field.unique);
    if ('defaultValue' in field && field.defaultValue !== undefined) {
      map.set('defaultValue', field.defaultValue);
    }
    if (field.type === 'enum' && 'enumValues' in field) {
      map.set('enumValues', field.enumValues);
    }
    return map;
  }

  private relationToMap(relation: Relation) {
    const map = new Y.Map<unknown>();
    map.set('id', relation.id);
    map.set('from', relation.from);
    map.set('to', relation.to);
    map.set('kind', relation.kind);
    return map;
  }

  private buildSnapshot(): ProjectSnapshot {
    const models = this.models.toArray().map((model) => {
      const fields = (model.get('fields') as Y.Array<Y.Map<unknown>>).toArray();
      return {
        id: model.get('id') as string,
        name: model.get('name') as string,
        fields: fields.map((field) => this.fieldFromMap(field)),
      };
    }) as Model[];

    const relations = this.relations.toArray().map((relation) => ({
      id: relation.get('id') as string,
      from: relation.get('from') as string,
      to: relation.get('to') as string,
      kind: relation.get('kind') as RelationKind,
    }));

    const layout: Project['layout'] = {};
    for (const [modelId, position] of this.layout.entries()) {
      layout[modelId] = position;
    }

    return {
      version: this.meta.get('version') as 1,
      name: this.meta.get('name') as string,
      models,
      relations,
      layout,
    };
  }

  private fieldFromMap(field: Y.Map<unknown>): Field {
    const type = field.get('type') as FieldType;
    const base = {
      id: field.get('id') as string,
      name: field.get('name') as string,
      required: field.get('required') as boolean,
      unique: field.get('unique') as boolean,
    };
    const defaultValue = field.get('defaultValue');

    if (type === 'enum') {
      return {
        ...base,
        type,
        enumValues: (field.get('enumValues') as string[] | undefined) ?? [],
        ...(defaultValue !== undefined
          ? { defaultValue: defaultValue as string }
          : {}),
      };
    }
    if (type === 'number') {
      return {
        ...base,
        type,
        ...(defaultValue !== undefined
          ? { defaultValue: defaultValue as number }
          : {}),
      };
    }
    if (type === 'boolean') {
      return {
        ...base,
        type,
        ...(defaultValue !== undefined
          ? { defaultValue: defaultValue as boolean }
          : {}),
      };
    }
    if (type === 'date') {
      return {
        ...base,
        type,
        ...(typeof defaultValue === 'string'
          ? { defaultValue: defaultValue as 'now' | string }
          : {}),
      };
    }
    if (type === 'json') {
      return {
        ...base,
        type,
        ...(defaultValue !== undefined ? { defaultValue: defaultValue } : {}),
      } as Field;
    }
    return {
      ...base,
      type: 'string',
      ...(typeof defaultValue === 'string' ? { defaultValue } : {}),
    };
  }
}
