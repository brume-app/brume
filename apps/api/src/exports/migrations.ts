import { generate, type GenerationIssue } from '@brume/generator';
import type { Project } from '@brume/shared';
import { migrateDiff } from './prismaCli.js';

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
 * Computes what an export of `project` adds to the migration history
 * (ADR-013): the migrations from the last export, with `prisma migrate diff`.
 *
 * @remarks
 * - The first export diffs from an empty database, and gives `init`.
 * - New values of an existing enum come first, alone in `add_enum_values`:
 *   PostgreSQL refuses to use a value in the transaction that adds it, for
 *   example as a default. The rest of the change follows in `update`.
 * - Each migration is one transaction, so a failure leaves the database
 *   unchanged. Prisma's own `BEGIN` and `COMMIT`, written around some changes
 *   such as a removed enum value, are removed first: a nested `COMMIT` would
 *   end the transaction early.
 *
 * @param previous - The last export, or `undefined` for the first one.
 * @param project - The saved project to export.
 * @throws ProjectIssuesError when the generator refuses the project.
 */
export async function planExport(
  previous: ExportSnapshot | undefined,
  project: Project,
): Promise<ExportPlan> {
  const schema = await schemaOf(project);

  if (!previous) {
    const sql = await migrateDiff(undefined, schema);
    if (!sql) throw new Error('migrate diff found no table to create');
    return { schema, migrations: [{ label: 'init', sql: transaction(sql) }] };
  }

  const migrations: MigrationScript[] = [];
  let from = previous.schema;
  const withNewValues = addEnumValues(previous.document, project);
  if (withNewValues) {
    const enumSchema = await schemaOf(withNewValues);
    const sql = await migrateDiff(from, enumSchema);
    if (sql) {
      migrations.push({ label: 'add_enum_values', sql: transaction(sql) });
    }
    from = enumSchema;
  }
  const sql = await migrateDiff(from, schema);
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
  const body = sql.replace(/^(BEGIN|COMMIT);\n/gm, '').trim();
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
