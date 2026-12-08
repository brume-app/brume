import type { Field, Model, Project, Relation } from '@brume/shared';
import { keepsColumn } from './compare.js';

/**
 * Kind of a risky change. The first five lose data, the last three can make
 * the migration fail on some existing rows.
 */
export type ExportChangeKind =
  | 'model-removed'
  | 'field-removed'
  | 'field-recreated'
  | 'enum-value-removed'
  | 'relation-removed'
  | 'relation-moved'
  | 'unique-added'
  | 'required-added'
  | 'relation-unique-added';

/** A change since the last export that loses data or can fail on rows. */
export interface ExportChange {
  /**
   * Identity of the change, which the user confirms: `<kind>:<item id>`, and
   * the value for a removed enum value. It stays the same between two reads
   * of the same change.
   */
  id: string;
  kind: ExportChangeKind;
  /** The model of a change to a model or a field. */
  modelId?: string;
  /** The field of a change to a field. */
  fieldId?: string;
  /** The relation of a change to a relation. */
  relationId?: string;
  /** What happens to the existing rows, for the user. */
  message: string;
}

/** The risky changes of an export, by what the user must do about them. */
export interface RiskyChanges {
  /** Changes that lose data: the user must confirm each one. */
  dataLoss: ExportChange[];
  /** Changes that make the migration fail if some rows do not fit. */
  warnings: ExportChange[];
}

/**
 * Lists the changes since the last export that lose data or can fail on
 * existing rows, comparing items by id (ADR-013).
 *
 * @remarks
 * Only the models of the last export can have rows. The messages use the new
 * names, or the last exported ones for a removed item. Measured on Prisma
 * 7.10.1:
 *
 * - A removed model or field is dropped with its data. So is a field whose
 *   type change creates its column again (see `keepsColumn`).
 * - A removed enum value changes the type of the column, and the cast fails
 *   on a row that still holds the value: those rows must change first.
 * - The links of a relation are lost when it is removed, or when they move:
 *   to a join table or out of one, or to the foreign key of another model.
 *   Between one-to-one and one-to-many, the foreign key stays.
 * - A new unique constraint fails on duplicate values, and a field that
 *   becomes required and unique gets no value for the existing rows (see
 *   `compareProjects`), so it fails on a row without one.
 *
 * @param previous - The project of the last export.
 * @param project - The project to export, which `validate` accepts.
 */
export function riskyChanges(
  previous: Project,
  project: Project,
): RiskyChanges {
  const dataLoss: ExportChange[] = [];
  const warnings: ExportChange[] = [];
  const models = new Map(project.models.map((model) => [model.id, model]));
  const previousModels = new Map(
    previous.models.map((model) => [model.id, model]),
  );
  const modelName = (id: string) =>
    (models.get(id) ?? previousModels.get(id))?.name ?? id;

  for (const before of previous.models) {
    const model = models.get(before.id);
    if (!model) {
      dataLoss.push({
        id: `model-removed:${before.id}`,
        kind: 'model-removed',
        modelId: before.id,
        message: `Deletes the ${before.name} table and every row in it`,
      });
      continue;
    }
    for (const old of before.fields) {
      const field = model.fields.find(({ id }) => id === old.id);
      fieldChanges(model, old, field, dataLoss, warnings);
    }
  }

  const relations = new Map(
    project.relations.map((relation) => [relation.id, relation]),
  );
  for (const old of previous.relations) {
    const relation = relations.get(old.id);
    const between = `${modelName(old.from)} and ${modelName(old.to)}`;
    if (!relation) {
      dataLoss.push({
        id: `relation-removed:${old.id}`,
        kind: 'relation-removed',
        relationId: old.id,
        message: `Deletes the links of the relation between ${between}`,
      });
    } else if (linksStorage(old) !== linksStorage(relation)) {
      dataLoss.push({
        id: `relation-moved:${old.id}`,
        kind: 'relation-moved',
        relationId: old.id,
        message: `The links of the relation between ${between} are stored elsewhere now: the existing links are deleted`,
      });
    } else if (old.kind === 'one-to-many' && relation.kind === 'one-to-one') {
      warnings.push({
        id: `relation-unique-added:${old.id}`,
        kind: 'relation-unique-added',
        relationId: old.id,
        message: `The relation between ${between} becomes one-to-one: the migration fails if a ${modelName(relation.from)} is linked to several ${modelName(relation.to)}`,
      });
    }
  }
  return { dataLoss, warnings };
}

/** The changes of a field of the last export, still in its model or not. */
function fieldChanges(
  model: Model,
  old: Field,
  field: Field | undefined,
  dataLoss: ExportChange[],
  warnings: ExportChange[],
): void {
  const ids = { modelId: model.id, fieldId: old.id };
  if (!field) {
    dataLoss.push({
      id: `field-removed:${old.id}`,
      kind: 'field-removed',
      ...ids,
      message: `Deletes the ${old.name} column of ${model.name} and its values`,
    });
    return;
  }
  const name = `${model.name}.${field.name}`;
  if (!keepsColumn(old, field)) {
    dataLoss.push({
      id: `field-recreated:${old.id}`,
      kind: 'field-recreated',
      ...ids,
      message: `${name} changes from ${old.type} to ${field.type}, so its column is created again: its values are deleted`,
    });
    return;
  }
  if (old.type === 'enum' && field.type === 'enum') {
    for (const value of old.enumValues) {
      if (field.enumValues.includes(value)) continue;
      dataLoss.push({
        id: `enum-value-removed:${old.id}:${value}`,
        kind: 'enum-value-removed',
        ...ids,
        message: `Removes ${value} from ${name}: the migration fails while a row still holds it, so those rows must change first`,
      });
    }
  }
  if (!old.unique && field.unique) {
    warnings.push({
      id: `unique-added:${old.id}`,
      kind: 'unique-added',
      ...ids,
      message: `${name} becomes unique: the migration fails if two rows hold the same value`,
    });
  }
  if (!old.required && field.required && field.unique) {
    warnings.push({
      id: `required-added:${old.id}`,
      kind: 'required-added',
      ...ids,
      message: `${name} becomes required and unique, so one value cannot fill the existing rows: the migration fails if a row has none`,
    });
  }
}

/**
 * Where the links of a relation are stored: a join table between its two
 * models, or the foreign key `parse` puts on the `to` model, which points to
 * the `from` model.
 */
function linksStorage({ kind, from, to }: Relation): string {
  return kind === 'many-to-many'
    ? `join:${[from, to].sort().join(',')}`
    : `foreign-key:${to}->${from}`;
}
