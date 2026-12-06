import type { Project } from '@brume/shared';
import { enumName, PRIMARY_KEY_NAME, relationNames } from './naming.js';

/**
 * Kind of a database object, which says how it is renamed: a table, a column
 * or an enum type, a constraint or an index of a table, or a part of the join
 * table Prisma creates for a many-to-many relation.
 */
export type DatabaseObjectKind =
  | 'table'
  | 'column'
  | 'enum'
  | 'primary-key'
  | 'unique-key'
  | 'foreign-key'
  | 'index'
  | 'join-table'
  | 'join-column'
  | 'join-primary-key'
  | 'join-index'
  | 'join-foreign-key';

/** A database object Prisma creates for a project, with the name it gets. */
export interface DatabaseObject {
  /**
   * Identity of the object, built from the ids of the items it comes from: it
   * stays the same when the items are renamed.
   */
  key: string;
  kind: DatabaseObjectKind;
  /** The name Prisma gives the object, with its default naming. */
  name: string;
  /** Key of the table of a column, a constraint or an index. */
  table?: string;
}

/**
 * Lists the database objects of a project, with the names Prisma derives for
 * them (measured on Prisma 7.10.1): tables, columns and enum types, primary
 * keys, unique keys, foreign keys and their indexes, and join tables.
 *
 * @remarks
 * `apps/api` compares the objects of two versions of a project by key, so a
 * renamed model, field or enum keeps its data (ADR-013). The key of a join
 * table's primary key and index includes the model of the column they start
 * with: a rename that swaps the `A` and `B` columns changes their key, since
 * they must be built again on the other column.
 *
 * @param project - A project `validate` accepts.
 */
export function databaseObjects(project: Project): DatabaseObject[] {
  const objects: DatabaseObject[] = [];
  const models = new Map(project.models.map((model) => [model.id, model]));

  for (const model of project.models) {
    const table = `model:${model.id}`;
    objects.push(
      { key: table, kind: 'table', name: model.name },
      {
        key: `${table}:primary-key`,
        kind: 'primary-key',
        name: `${model.name}_pkey`,
        table,
      },
      {
        key: `${table}:column:${PRIMARY_KEY_NAME}`,
        kind: 'column',
        name: PRIMARY_KEY_NAME,
        table,
      },
    );
    for (const field of model.fields) {
      const column = `field:${field.id}`;
      objects.push({ key: column, kind: 'column', name: field.name, table });
      if (field.unique) {
        objects.push({
          key: `${column}:unique-key`,
          kind: 'unique-key',
          name: `${model.name}_${field.name}_key`,
          table,
        });
      }
      if (field.type === 'enum') {
        objects.push({
          key: `${column}:enum`,
          kind: 'enum',
          name: enumName(model.name, field.name),
        });
      }
    }
  }

  for (const relation of project.relations) {
    const from = models.get(relation.from);
    const to = models.get(relation.to);
    if (!from || !to) continue;
    const key = `relation:${relation.id}`;
    const { foreignKey } = relationNames(relation.kind, from.name, to.name);

    if (foreignKey) {
      const table = `model:${to.id}`;
      const prefix = `${to.name}_${foreignKey}`;
      objects.push(
        { key, kind: 'column', name: foreignKey, table },
        {
          key: `${key}:foreign-key`,
          kind: 'foreign-key',
          name: `${prefix}_fkey`,
          table,
        },
        relation.kind === 'one-to-one'
          ? {
              key: `${key}:unique-key`,
              kind: 'unique-key',
              name: `${prefix}_key`,
              table,
            }
          : {
              key: `${key}:index`,
              kind: 'index',
              name: `${prefix}_idx`,
              table,
            },
      );
      continue;
    }

    // Prisma sorts the two model names by code point: the first one is `A`.
    const [a, b] = [from, to].sort((x, y) => (x.name < y.name ? -1 : 1));
    const name = `_${a.name}To${b.name}`;
    objects.push(
      { key, kind: 'join-table', name },
      {
        key: `${key}:column:${a.id}`,
        kind: 'join-column',
        name: 'A',
        table: key,
      },
      {
        key: `${key}:column:${b.id}`,
        kind: 'join-column',
        name: 'B',
        table: key,
      },
      {
        key: `${key}:primary-key:${a.id}`,
        kind: 'join-primary-key',
        name: `${name}_AB_pkey`,
        table: key,
      },
      {
        key: `${key}:index:${b.id}`,
        kind: 'join-index',
        name: `${name}_B_index`,
        table: key,
      },
      {
        key: `${key}:foreign-key:${a.id}`,
        kind: 'join-foreign-key',
        name: `${name}_A_fkey`,
        table: key,
      },
      {
        key: `${key}:foreign-key:${b.id}`,
        kind: 'join-foreign-key',
        name: `${name}_B_fkey`,
        table: key,
      },
    );
  }
  return objects;
}
