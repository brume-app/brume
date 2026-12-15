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

/**
 * Plain project data exposed to canvas components after a Yjs transaction.
 */
export type ProjectSnapshot = Project;

/**
 * Holds the canvas project in a Yjs document and exposes document operations.
 *
 * React Flow nodes and edges should be derived from the snapshot returned by
 * {@link getSnapshot}; edits should go through this store.
 */
export class ProjectStore {
  /** The Yjs document containing the project. */
  readonly doc = new Y.Doc();

  /** Project version and name. */
  readonly meta: Y.Map<unknown>;

  /** Models and their fields, in project order. */
  readonly models: Y.Array<Y.Map<unknown>>;

  /** Relations between models. */
  readonly relations: Y.Array<Y.Map<unknown>>;

  /** Canvas positions keyed by model id. */
  readonly layout: Y.Map<Position>;

  /** Undo manager for local project changes. */
  readonly undoManager: Y.UndoManager;

  private listeners = new Set<() => void>();
  private snapshot: ProjectSnapshot;
  private readonly networkOrigin = Symbol('network');

  /**
   * Creates the store and initializes its document from a project.
   *
   * @param initialProject - Initial document data; defaults to an empty project.
   */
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

  /**
   * Subscribes to project snapshot and undo-history changes.
   *
   * @param listener - Callback invoked when the store changes.
   * @returns A function that removes the subscription.
   */
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /**
   * Returns the latest plain project snapshot.
   */
  getSnapshot = () => this.snapshot;

  /** Returns whether an undo operation is available. */
  canUndo = () => this.undoManager.undoStack.length > 0;
  /** Returns whether a redo operation is available. */
  canRedo = () => this.undoManager.redoStack.length > 0;

  /** Undoes the last local change. */
  undo = () => this.undoManager.undo();
  /** Redoes the last undone change. */
  redo = () => this.undoManager.redo();

  /**
   * Replaces the document contents and clears undo history.
   *
   * @param project - Project data to load into the document.
   */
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

  /**
   * Adds a model and its canvas position in one transaction.
   *
   * @param model - Model data to add.
   * @param position - Initial canvas position for the model.
   */
  addModel(model: Model, position: Position) {
    this.transactUndoable(() => {
      this.models.push([this.modelToMap(model)]);
      this.layout.set(model.id, position);
    });
  }

  /**
   * Deletes a model, its position, and relations connected to it.
   *
   * @param modelId - Id of the model to delete.
   */
  deleteModel(modelId: string) {
    this.transactUndoable(() => this.removeModel(modelId));
  }

  /**
   * Deletes models and relations as a single undo step.
   *
   * @param modelIds - Ids of the models to delete.
   * @param relationIds - Ids of the relations to delete.
   */
  deleteModelsAndRelations(
    modelIds: readonly string[],
    relationIds: readonly string[],
  ) {
    this.transactUndoable(() => {
      for (const modelId of modelIds) {
        this.removeModel(modelId);
      }
      for (const relationId of relationIds) {
        this.removeRelation(relationId);
      }
    });
  }

  private removeModel(modelId: string) {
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
  }

  /**
   * Applies model property changes.
   *
   * @param modelId - Id of the model to update.
   * @param changes - Model properties to update.
   */
  updateModel(
    modelId: string,
    changes: Partial<Pick<Model, 'name' | 'softDelete'>>,
  ) {
    const update = () => {
      const model = this.findModel(modelId);
      if (!model) return;
      if (changes.name !== undefined) model.set('name', changes.name);
      if ('softDelete' in changes) {
        if (changes.softDelete === undefined) model.delete('softDelete');
        else model.set('softDelete', changes.softDelete);
      }
    };

    if ('softDelete' in changes) this.transactUndoable(update);
    else this.doc.transact(update);
  }

  /**
   * Adds a field to a model.
   *
   * @param modelId - Id of the model that will contain the field.
   * @param field - Field data to add.
   */
  addField(modelId: string, field: Field) {
    this.transactUndoable(() => {
      const model = this.findModel(modelId);
      const fields = model?.get('fields') as
        Y.Array<Y.Map<unknown>> | undefined;
      fields?.push([this.fieldToMap(field)]);
    });
  }

  /**
   * Applies field changes, keeping type-specific properties consistent.
   *
   * @param modelId - Id of the model containing the field.
   * @param fieldId - Id of the field to update.
   * @param changes - Field properties to update.
   */
  updateField(modelId: string, fieldId: string, changes: Partial<Field>) {
    const changeKeys = Object.keys(changes);
    const fields = this.findModel(modelId)?.get('fields') as
      Y.Array<Y.Map<unknown>> | undefined;
    const fieldType = fields
      ?.toArray()
      .find((field) => field.get('id') === fieldId)
      ?.get('type');
    // Text fields persist per keystroke; other field changes are discrete.
    const isTextEdit =
      (changeKeys.length === 1 && changeKeys[0] === 'name') ||
      (changeKeys.length === 1 &&
        changeKeys[0] === 'defaultValue' &&
        fieldType === 'string');
    const update = () => {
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
          const validation = field.get('validation') as
            Record<string, unknown> | undefined;
          const allowedValidationKeys =
            changes.type === 'string'
              ? ['minLength', 'maxLength', 'pattern']
              : changes.type === 'number'
                ? ['min', 'max']
                : [];
          const compatibleValidation = Object.fromEntries(
            Object.entries(validation ?? {}).filter(([key]) =>
              allowedValidationKeys.includes(key),
            ),
          );
          if (Object.keys(compatibleValidation).length > 0) {
            field.set('validation', compatibleValidation);
          } else {
            field.delete('validation');
          }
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
    };

    if (isTextEdit) this.doc.transact(update);
    else this.transactUndoable(update);
  }

  /**
   * Removes a field from a model.
   *
   * @param modelId - Id of the model containing the field.
   * @param fieldId - Id of the field to remove.
   */
  removeField(modelId: string, fieldId: string) {
    this.transactUndoable(() => {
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

  /**
   * Adds a relation between models.
   *
   * @param relation - Relation data to add.
   */
  addRelation(relation: Relation) {
    this.transactUndoable(() => {
      this.relations.push([this.relationToMap(relation)]);
    });
  }

  /**
   * Changes a relation's cardinality.
   *
   * @param relationId - Id of the relation to update.
   * @param kind - New relation cardinality.
   */
  updateRelation(relationId: string, kind: RelationKind) {
    this.transactUndoable(() => {
      for (let index = 0; index < this.relations.length; index += 1) {
        const relation = this.relations.get(index);
        if (relation?.get('id') === relationId) {
          relation.set('kind', kind);
          break;
        }
      }
    });
  }

  /**
   * Removes a relation.
   *
   * @param relationId - Id of the relation to remove.
   */
  deleteRelation(relationId: string) {
    this.transactUndoable(() => this.removeRelation(relationId));
  }

  private removeRelation(relationId: string) {
    for (let index = 0; index < this.relations.length; index += 1) {
      if (this.relations.get(index)?.get('id') === relationId) {
        this.relations.delete(index, 1);
        break;
      }
    }
  }

  /**
   * Updates one or more model positions as a single undo step.
   *
   * @param layout - Positions keyed by model id.
   * @param separateUndoStep - Whether to isolate this update from adjacent edits.
   */
  updateLayouts(layout: Record<string, Position>, separateUndoStep = true) {
    const update = () => {
      for (const [modelId, position] of Object.entries(layout)) {
        const current = this.layout.get(modelId);
        if (current?.x !== position.x || current?.y !== position.y) {
          this.layout.set(modelId, position);
        }
      }
    };

    if (separateUndoStep) this.transactUndoable(update);
    else this.doc.transact(update);
  }

  private transactUndoable(action: () => void) {
    this.undoManager.stopCapturing();
    try {
      this.doc.transact(action);
    } finally {
      this.undoManager.stopCapturing();
    }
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
    if (model.softDelete !== undefined) {
      map.set('softDelete', model.softDelete);
    }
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
    if ('validation' in field && field.validation !== undefined) {
      map.set('validation', field.validation);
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
        ...(model.get('softDelete') !== undefined
          ? { softDelete: model.get('softDelete') as boolean }
          : {}),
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
    const validation = field.get('validation');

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
        ...(validation !== undefined
          ? {
              validation: validation as Extract<
                Field,
                { type: 'number' }
              >['validation'],
            }
          : {}),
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
      ...(validation !== undefined
        ? {
            validation: validation as Extract<
              Field,
              { type: 'string' }
            >['validation'],
          }
        : {}),
      ...(typeof defaultValue === 'string' ? { defaultValue } : {}),
    };
  }
}
