import {
  databaseObjects,
  generate,
  type GenerationIssue,
} from '@brume/generator';
import type { Field, Project } from '@brume/shared';
import { type ExportChange, riskyChanges } from './changes.js';
import {
  compareProjects,
  fieldOf,
  type NeededValue,
  valueIssues,
} from './compare.js';
import { migrateDiff } from './prismaCli.js';
import { renameSql } from './renames.js';

/** What the API keeps of the last export of a project. */
export interface ExportSnapshot {
  /** The project document, as exported. */
  document: Project;
  /** The Prisma schema the generator wrote for it. */
  schema: string;
}

/** A migration to append to the history, before it gets its name. */
export interface MigrationScript {
  /** End of the folder name, after the timestamp: `init`, `add_enum_values` or `update`. */
  label: string;
  /** Content of its `migration.sql`: one transaction. */
  sql: string;
}

/** What an export adds, computed by {@link planExport}. */
export interface ExportPlan {
  /** The Prisma schema of the new export. */
  schema: string;
  /** The migrations to append, in order. Empty when the database needs no change. */
  migrations: MigrationScript[];
}

/** Thrown when the generator refuses the project: nothing can be exported. */
export class ProjectIssuesError extends Error {
  constructor(readonly issues: GenerationIssue[]) {
    super(`The project has ${issues.length} issue(s)`);
  }
}

/**
 * Thrown when the migration cannot keep the existing rows: a value for them
 * is missing or invalid, or a change is refused. Nothing can be exported.
 */
export class ExportRefusedError extends Error {
  constructor(readonly issues: GenerationIssue[]) {
    super(`The export has ${issues.length} issue(s)`);
  }
}

/**
 * Thrown when the user did not confirm every change that loses data, for
 * example a change made after they read the list. Nothing can be exported.
 */
export class UnconfirmedChangesError extends Error {
  constructor(readonly changes: ExportChange[]) {
    super(`${changes.length} change(s) that lose data are not confirmed`);
  }
}

/** What the user chose for an export, after reading its changes. */
export interface ExportChoices {
  /** The value of the existing rows for each field that needs one, by field id. */
  values?: Readonly<Record<string, unknown>>;
  /** The ids of the changes that lose data the user confirmed (see `riskyChanges`). */
  confirmed?: readonly string[];
}

/**
 * Computes what an export of `project` adds to the migration history
 * (ADR-013): the migrations from the last export, with `prisma migrate diff`,
 * plus what Prisma cannot know, from the ids of the items.
 *
 * @remarks
 * - The first export diffs from an empty database, and gives `init`.
 * - New values of an existing enum come first, alone in `add_enum_values`:
 *   PostgreSQL refuses to use a value in the transaction that adds it, for
 *   example as a default. The rest of the change follows in `update`.
 * - A renamed model, field or enum keeps its data. Prisma, which only sees
 *   names, would drop it and add it again. So `migrate diff` first drops the
 *   items the project no longer has, then the API renames every object of the
 *   renamed items by id (see `renameSql`), and `migrate diff` does the rest.
 * - A field whose existing rows need a value (see `compareProjects`) is first
 *   added or kept optional. The rows where it is `NULL` get the value given
 *   for them, then `migrate diff` makes it required.
 * - Every change that loses data (see `riskyChanges`) must be confirmed.
 * - Each migration is one transaction, so a failure leaves the database
 *   unchanged. Prisma's own `BEGIN` and `COMMIT`, written around some changes
 *   such as a removed enum value, are removed first: a nested `COMMIT` would
 *   end the transaction early.
 *
 * @param previous - The last export, or `undefined` for the first one.
 * @param project - The saved project to export.
 * @param choices - The values for the existing rows, and the confirmed
 * changes.
 * @throws ProjectIssuesError when the generator refuses the project.
 * @throws ExportRefusedError when a value is missing or invalid, or a change
 * is refused.
 * @throws UnconfirmedChangesError when a change that loses data is not
 * confirmed.
 */
export async function planExport(
  previous: ExportSnapshot | undefined,
  project: Project,
  { values = {}, confirmed = [] }: ExportChoices = {},
): Promise<ExportPlan> {
  const schema = await schemaOf(project);

  if (!previous) {
    const sql = await migrateDiff(undefined, schema);
    if (!sql) throw new Error('migrate diff found no table to create');
    return { schema, migrations: [{ label: 'init', sql: transaction(sql) }] };
  }

  const changes = compareProjects(previous.document, project);
  const issues = [
    ...changes.refusals,
    ...valueIssues(project, changes.neededValues, values),
  ];
  if (issues.length > 0) throw new ExportRefusedError(issues);
  const unconfirmed = riskyChanges(previous.document, project).dataLoss.filter(
    ({ id }) => !confirmed.includes(id),
  );
  if (unconfirmed.length > 0) throw new UnconfirmedChangesError(unconfirmed);

  const migrations: MigrationScript[] = [];
  let from = previous.schema;
  let base = previous.document;
  const withNewValues = addEnumValues(base, project);
  if (withNewValues) {
    const enumSchema = await stepSchemaOf(withNewValues);
    const sql = await migrateDiff(from, enumSchema);
    if (sql) {
      migrations.push({ label: 'add_enum_values', sql: transaction(sql) });
    }
    from = enumSchema;
    base = withNewValues;
  }

  const update: (string | undefined)[] = [];
  if (changes.renamed) {
    const kept = withoutRemovedItems(base, project);
    const keptSchema = await stepSchemaOf(kept);
    update.push(await migrateDiff(from, keptSchema));
    const renamed = withNewNames(kept, project);
    const statements = renameSql(
      databaseObjects(kept),
      databaseObjects(renamed),
    );
    if (statements.length > 0) {
      update.push(['-- Renames, matched by id', ...statements].join('\n'));
    }
    from = await stepSchemaOf(renamed);
  }
  if (changes.neededValues.length > 0) {
    const optional = withOptionalFields(project, changes.neededValues);
    const optionalSchema = await stepSchemaOf(optional);
    update.push(await migrateDiff(from, optionalSchema));
    update.push(fillSql(project, changes.neededValues, values));
    from = optionalSchema;
  }
  update.push(await migrateDiff(from, schema));

  const sql = update
    .flatMap((part) => (part?.trim() ? [part.trim()] : []))
    .join('\n\n');
  if (sql) migrations.push({ label: 'update', sql: transaction(sql) });
  return { schema, migrations };
}

/**
 * Names the new migrations `YYYYMMDDHHMMSS_<label>`, like `prisma migrate
 * dev`, with the UTC time of the export.
 *
 * @remarks
 * `migrate deploy` applies the migrations in the order of their names, so
 * each new name sorts after the last one, one second later at least, even if
 * the clock went back or two exports ran in the same second.
 *
 * @param labels - The labels of the new migrations, in order.
 * @param now - The time of the export.
 * @param lastName - The name of the last migration of the history, if any.
 */
export function nameMigrations(
  labels: string[],
  now: Date,
  lastName?: string,
): string[] {
  let seconds = Math.floor(now.getTime() / 1000);
  if (lastName) seconds = Math.max(seconds, secondsOf(lastName) + 1);
  return labels.map((label, index) => `${stamp(seconds + index)}_${label}`);
}

/** The Prisma schema the generator writes for a project. */
async function schemaOf(project: Project): Promise<string> {
  const result = await generate(project);
  if (!result.ok) throw new ProjectIssuesError(result.issues);
  const file = result.files.find(({ path }) => path === 'prisma/schema.prisma');
  if (!file) throw new Error('The generator wrote no prisma/schema.prisma');
  return file.content;
}

/**
 * The Prisma schema of an intermediate project, built from the last export
 * and the new project. It is valid when both are: a failure is a bug.
 */
async function stepSchemaOf(project: Project): Promise<string> {
  try {
    return await schemaOf(project);
  } catch (error) {
    if (!(error instanceof ProjectIssuesError)) throw error;
    throw new Error(
      `An intermediate step of the export is invalid: ${JSON.stringify(error.issues)}`,
      { cause: error },
    );
  }
}

/** The previous project without the models, fields and relations `project` no longer has. */
function withoutRemovedItems(previous: Project, project: Project): Project {
  const fieldIds = new Set(
    project.models.flatMap((model) =>
      model.fields.map((field) => `${model.id}/${field.id}`),
    ),
  );
  const modelIds = new Set(project.models.map(({ id }) => id));
  const relationIds = new Set(project.relations.map(({ id }) => id));
  return {
    ...previous,
    models: previous.models
      .filter(({ id }) => modelIds.has(id))
      .map((model) => ({
        ...model,
        fields: model.fields.filter(({ id }) =>
          fieldIds.has(`${model.id}/${id}`),
        ),
      })),
    relations: previous.relations.filter(
      ({ id, from, to }) =>
        relationIds.has(id) && modelIds.has(from) && modelIds.has(to),
    ),
  };
}

/** The previous project, with the names `project` gives to its models and fields. */
function withNewNames(previous: Project, project: Project): Project {
  const models = new Map(project.models.map((model) => [model.id, model]));
  return {
    ...previous,
    models: previous.models.map((model) => {
      const next = models.get(model.id);
      const fields = new Map(next?.fields.map((field) => [field.id, field]));
      return {
        ...model,
        name: next?.name ?? model.name,
        fields: model.fields.map((field) => ({
          ...field,
          name: fields.get(field.id)?.name ?? field.name,
        })),
      };
    }),
  };
}

/** The project, with the fields that need a value made optional. */
function withOptionalFields(
  project: Project,
  neededValues: NeededValue[],
): Project {
  const ids = new Set(neededValues.map(({ fieldId }) => fieldId));
  return {
    ...project,
    models: project.models.map((model) => ({
      ...model,
      fields: model.fields.map((field) =>
        ids.has(field.id) ? { ...field, required: false } : field,
      ),
    })),
  };
}

/** Fills the rows where a field that needs a value is `NULL`. */
function fillSql(
  project: Project,
  neededValues: NeededValue[],
  values: Readonly<Record<string, unknown>>,
): string {
  const names = new Map(
    databaseObjects(project).map(({ key, name }) => [key, name]),
  );
  const statements = neededValues.map(({ modelId, fieldId }) => {
    const table = quote(names.get(`model:${modelId}`) ?? '');
    const column = quote(names.get(`field:${fieldId}`) ?? '');
    const value = sqlValue(
      fieldOf(project, fieldId),
      values[fieldId],
      names.get(`field:${fieldId}:enum`),
    );
    return `UPDATE ${table} SET ${column} = ${value} WHERE ${column} IS NULL;`;
  });
  return ['-- Values for the existing rows', ...statements].join('\n');
}

/** A value checked by `valueIssues`, written in SQL for the column of `field`. */
function sqlValue(field: Field, value: unknown, enumType = ''): string {
  switch (field.type) {
    case 'string':
      return literal(String(value));
    case 'number':
      return String(value);
    case 'boolean':
      return value ? 'TRUE' : 'FALSE';
    case 'date':
      return value === 'now' ? 'CURRENT_TIMESTAMP' : literal(String(value));
    case 'json':
      return `${literal(JSON.stringify(value))}::jsonb`;
    case 'enum':
      return `${literal(String(value))}::${quote(enumType)}`;
    default:
      throw new Error(`Unknown field type ${field satisfies never}`);
  }
}

/** A quoted SQL string. */
function literal(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

/** A quoted SQL identifier. */
function quote(name: string): string {
  return `"${name.replaceAll('"', '""')}"`;
}

/**
 * The previous project, with the values that `project` adds to its enum
 * fields, or `undefined` when no enum gets a new value. Fields are matched by
 * id, and new values keep the order of `project`.
 */
function addEnumValues(
  previous: Project,
  project: Project,
): Project | undefined {
  const newFields = new Map(
    project.models.flatMap((model) =>
      model.fields.map((field) => [`${model.id}/${field.id}`, field] as const),
    ),
  );
  let added = false;
  const models = previous.models.map((model) => ({
    ...model,
    fields: model.fields.map((field) => {
      const next = newFields.get(`${model.id}/${field.id}`);
      if (field.type !== 'enum' || next?.type !== 'enum') return field;
      const values = next.enumValues.filter(
        (value) => !field.enumValues.includes(value),
      );
      if (values.length === 0) return field;
      added = true;
      return { ...field, enumValues: [...field.enumValues, ...values] };
    }),
  }));
  return added ? { ...previous, models } : undefined;
}

/** Wraps a script in one transaction, without Prisma's own `BEGIN` and `COMMIT`. */
function transaction(sql: string): string {
  const body = sql.replace(/^(?:BEGIN|COMMIT);$\n?/gm, '').trim();
  return `-- One transaction: if a statement fails, the database stays unchanged.\nBEGIN;\n\n${body}\n\nCOMMIT;\n`;
}

/** Seconds since the epoch of the `YYYYMMDDHHMMSS` prefix of a name. */
function secondsOf(name: string): number {
  const [year, month, day, hour, minute, second] = (
    /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})/.exec(name) ?? []
  )
    .slice(1)
    .map(Number);
  if (year === undefined) throw new Error(`Unexpected migration name ${name}`);
  return Date.UTC(year, month - 1, day, hour, minute, second) / 1000;
}

/** `YYYYMMDDHHMMSS`, in UTC. */
function stamp(seconds: number): string {
  return new Date(seconds * 1000).toISOString().replace(/\D/g, '').slice(0, 14);
}
