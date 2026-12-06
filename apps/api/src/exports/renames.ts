import type { DatabaseObject, DatabaseObjectKind } from '@brume/generator';

/** Objects whose name PostgreSQL keeps in one namespace per schema. */
const SCHEMA_WIDE: ReadonlySet<DatabaseObjectKind> = new Set([
  'table',
  'join-table',
  'enum',
  'primary-key',
  'unique-key',
  'index',
  'join-primary-key',
  'join-index',
]);

/**
 * Writes the SQL that renames the database objects of a project, from their
 * names `before` the renames to their names `after`, matched by key.
 *
 * @remarks
 * Both lists must come from the same items, only renamed (see
 * `databaseObjects` in `@brume/generator`). The statements run in this order:
 *
 * 1. The primary key and the index of a join table whose `A` and `B` columns
 *    swap are dropped: they must be built on the other column.
 * 2. Tables, enum types and indexes are renamed. Renaming the index of a
 *    primary key renames the constraint too.
 * 3. Columns, then foreign keys, are renamed, table by table.
 * 4. The dropped primary keys and indexes are created again.
 *
 * A rename to a name another object still holds, as when two fields swap
 * their names, goes through a temporary name first.
 *
 * @returns The SQL statements, or none when no name changes.
 * @throws Error when an object of one list has no match in the other, except
 * the primary key and the index of a join table.
 */
export function renameSql(
  before: DatabaseObject[],
  after: DatabaseObject[],
): string[] {
  const beforeByKey = new Map(before.map((object) => [object.key, object]));
  const afterByKey = new Map(after.map((object) => [object.key, object]));
  const rebuilt = (object: DatabaseObject) =>
    object.kind === 'join-primary-key' || object.kind === 'join-index';

  const dropped = before.filter((object) => !afterByKey.has(object.key));
  const created = after.filter((object) => !beforeByKey.has(object.key));
  const unmatched = [...dropped, ...created].find((object) => !rebuilt(object));
  if (unmatched) {
    throw new Error(`No match for the database object ${unmatched.key}`);
  }
  const renamed = after.flatMap((object) => {
    const old = beforeByKey.get(object.key);
    return old && old.name !== object.name ? [{ old, object }] : [];
  });
  if (renamed.length === 0 && dropped.length === 0) return [];

  const tableName = (byKey: Map<string, DatabaseObject>, key = '') =>
    byKey.get(key)?.name ?? key;
  const statements: string[] = [];

  for (const object of dropped) {
    const table = quote(tableName(beforeByKey, object.table));
    statements.push(
      object.kind === 'join-primary-key'
        ? `ALTER TABLE ${table} DROP CONSTRAINT ${quote(object.name)};`
        : `DROP INDEX ${quote(object.name)};`,
    );
  }

  // Schema-wide names first, so that columns and constraints are renamed on
  // tables that already have their new name.
  const droppedNames = new Set(dropped.map(({ name }) => name));
  statements.push(
    ...ordered(
      renamed.filter(({ object }) => SCHEMA_WIDE.has(object.kind)),
      before
        .filter(({ kind }) => SCHEMA_WIDE.has(kind))
        .map(({ name }) => name)
        .filter((name) => !droppedNames.has(name)),
      (old, name, { object }) =>
        object.kind === 'table' || object.kind === 'join-table'
          ? `ALTER TABLE ${quote(old)} RENAME TO ${quote(name)};`
          : object.kind === 'enum'
            ? `ALTER TYPE ${quote(old)} RENAME TO ${quote(name)};`
            : `ALTER INDEX ${quote(old)} RENAME TO ${quote(name)};`,
    ),
  );

  for (const kinds of [
    ['column', 'join-column'],
    ['foreign-key', 'join-foreign-key'],
  ]) {
    const tables = new Set(
      after
        .filter(({ kind }) => kinds.includes(kind))
        .map(({ table }) => table),
    );
    for (const tableKey of tables) {
      const inTable = ({ kind, table }: DatabaseObject) =>
        kinds.includes(kind) && table === tableKey;
      const table = quote(tableName(afterByKey, tableKey));
      statements.push(
        ...ordered(
          renamed.filter(({ object }) => inTable(object)),
          before.filter(inTable).map(({ name }) => name),
          (old, name, { object }) =>
            object.kind === 'column' || object.kind === 'join-column'
              ? `ALTER TABLE ${table} RENAME COLUMN ${quote(old)} TO ${quote(name)};`
              : `ALTER TABLE ${table} RENAME CONSTRAINT ${quote(old)} TO ${quote(name)};`,
        ),
      );
    }
  }

  for (const object of created) {
    const table = quote(tableName(afterByKey, object.table));
    statements.push(
      object.kind === 'join-primary-key'
        ? `ALTER TABLE ${table} ADD CONSTRAINT ${quote(object.name)} PRIMARY KEY ("A", "B");`
        : `CREATE INDEX ${quote(object.name)} ON ${table}("B");`,
    );
  }
  return statements;
}

/**
 * Orders renames so that none targets a name still in use: a rename waits for
 * the object holding its new name to move away, and a cycle, such as two
 * names swapped, goes through a temporary name.
 *
 * @param taken - Every name of the namespace before the renames.
 */
function ordered<T extends { old: { name: string }; object: { name: string } }>(
  renames: T[],
  taken: string[],
  sql: (old: string, name: string, rename: T) => string,
): string[] {
  const names = new Set(taken);
  const pending = renames.map((rename) => ({ from: rename.old.name, rename }));
  const statements: string[] = [];
  let temporary = 0;

  while (pending.length > 0) {
    const index = pending.findIndex(
      ({ rename }) => !names.has(rename.object.name),
    );
    const next = pending[Math.max(index, 0)];
    let to = next.rename.object.name;
    if (index === -1) {
      if (!pending.some(({ from }) => from === to)) {
        throw new Error(`The name ${to} is already taken`);
      }
      do to = `brume_rename_${++temporary}`;
      while (names.has(to));
    }
    statements.push(sql(next.from, to, next.rename));
    names.delete(next.from);
    names.add(to);
    if (to === next.rename.object.name)
      pending.splice(pending.indexOf(next), 1);
    else next.from = to;
  }
  return statements;
}

/** A quoted SQL identifier. */
function quote(name: string): string {
  return `"${name.replaceAll('"', '""')}"`;
}
