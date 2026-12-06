import type { GenerationIssue } from '@brume/generator';
import { type Field, fieldSchema, type Project } from '@brume/shared';

/** A field whose existing rows need a value, given at export time. */
export interface NeededValue {
  modelId: string;
  fieldId: string;
  /** Path of the field in the new project. */
  path: GenerationIssue['path'];
  /**
   * Why: a new required field without a default, an optional field that
   * becomes required, or a required field whose type change drops the column
   * and adds it again.
   */
  reason: 'new-field' | 'now-required' | 'type-change';
}

/** What the export of a project needs from the rows of its last export. */
export interface ProjectChanges {
  /** Whether a model or a field of the last export has a new name. */
  renamed: boolean;
  /** The fields whose existing rows need a value. */
  neededValues: NeededValue[];
  /** The changes the migration cannot make on tables with rows. */
  refusals: GenerationIssue[];
}

/**
 * Compares the last exported project with the new one, item by item, by id
 * (ADR-013).
 *
 * @remarks
 * Only models of the last export can have rows: a new model needs nothing. A
 * unique field cannot take one value for every row, so on a model of the last
 * export, a new unique field that is required or has a default is refused,
 * and an optional field that becomes required and unique needs no value: the
 * migration only makes it required, and fails if a row is still `NULL`.
 */
export function compareProjects(
  previous: Project,
  project: Project,
): ProjectChanges {
  const previousModels = new Map(
    previous.models.map((model) => [model.id, model]),
  );
  let renamed = false;
  const neededValues: NeededValue[] = [];
  const refusals: GenerationIssue[] = [];

  project.models.forEach((model, m) => {
    const before = previousModels.get(model.id);
    if (!before) return;
    if (before.name !== model.name) renamed = true;
    const previousFields = new Map(
      before.fields.map((field) => [field.id, field]),
    );

    model.fields.forEach((field, f) => {
      const path = ['models', m, 'fields', f];
      const old = previousFields.get(field.id);
      if (old && old.name !== field.name) renamed = true;

      const added = !old || !keepsColumn(old, field);
      if (added) {
        if (
          field.unique &&
          (field.required || field.defaultValue !== undefined)
        ) {
          refusals.push({
            path,
            message: old
              ? 'This unique field changes type, so its column is created again: one value cannot fill every existing row. Make it optional, without a default'
              : 'A new unique field on a model with rows must be optional, without a default: one value cannot fill every existing row',
          });
        } else if (field.required && field.defaultValue === undefined) {
          neededValues.push({
            modelId: model.id,
            fieldId: field.id,
            path,
            reason: old ? 'type-change' : 'new-field',
          });
        }
      } else if (!old.required && field.required && !field.unique) {
        neededValues.push({
          modelId: model.id,
          fieldId: field.id,
          path,
          reason: 'now-required',
        });
      }
    });
  });
  return { renamed, neededValues, refusals };
}

/**
 * Checks the values given for the existing rows, against the type of each
 * field, like a default value.
 *
 * @param values - The value of each field, by field id.
 * @returns An issue for each value that is missing or invalid.
 */
export function valueIssues(
  project: Project,
  neededValues: NeededValue[],
  values: Readonly<Record<string, unknown>>,
): GenerationIssue[] {
  return neededValues.flatMap(({ fieldId, path, reason }) => {
    if (!Object.hasOwn(values, fieldId)) {
      return [{ path, message: MISSING_VALUE[reason] }];
    }
    const field = fieldOf(project, fieldId);
    const checked = fieldSchema.safeParse({
      ...field,
      defaultValue: values[fieldId],
    });
    return checked.success
      ? []
      : [
          {
            path,
            message: `The value for the existing rows is not valid for this field: ${checked.error.issues[0].message}`,
          },
        ];
  });
}

const MISSING_VALUE: Record<NeededValue['reason'], string> = {
  'new-field': 'The existing rows need a value for this new required field',
  'now-required': 'The existing rows need a value for this field, now required',
  'type-change':
    'The type of this field changes, so its column is created again: the existing rows need a value',
};

/**
 * Whether Prisma keeps the column when the field changes type (measured on
 * Prisma 7.10.1): only a change to `string` from a type other than `enum` is
 * done in place. Every other change drops the column and adds it again.
 */
export function keepsColumn(old: Field, field: Field): boolean {
  return (
    old.type === field.type || (field.type === 'string' && old.type !== 'enum')
  );
}

/** The field with this id, in any model of the project. */
export function fieldOf(project: Project, fieldId: string): Field {
  for (const model of project.models) {
    const field = model.fields.find(({ id }) => id === fieldId);
    if (field) return field;
  }
  throw new Error(`No field ${fieldId}`);
}
