import {
  projectLimits,
  type Model,
  type Project,
  type RelationKind,
} from '@brume/shared';
import { enumName, PRIMARY_KEY_NAME, relationNames } from './naming';
import type { GenerationIssue } from './types';

/**
 * Model and enum names that Prisma rejects.
 *
 * @remarks
 * Measured on Prisma 7.10.1: `prisma validate` rejects 57 of 131 candidate
 * names (its scalar type names, `PrismaClient` and the JavaScript keywords,
 * including `using`), and `prisma generate` also refuses `Prisma`, the name of
 * its client namespace. Field names have no reserved words.
 */
export const RESERVED_TYPE_NAMES: ReadonlySet<string> = new Set([
  ...['String', 'Int', 'Float', 'Boolean', 'DateTime', 'Json', 'Bytes'],
  ...['Decimal', 'BigInt', 'Prisma', 'PrismaClient'],
  ...['async', 'await', 'break', 'case', 'catch', 'class', 'const'],
  ...['continue', 'debugger', 'default', 'delete', 'do', 'else', 'enum'],
  ...['export', 'extends', 'false', 'finally', 'for', 'function', 'if'],
  ...['implements', 'import', 'in', 'instanceof', 'interface', 'let'],
  ...['new', 'null', 'package', 'private', 'protected', 'public'],
  ...['return', 'super', 'switch', 'this', 'throw', 'true', 'try'],
  ...['typeof', 'using', 'var', 'void', 'while', 'with', 'yield'],
]);

type Path = GenerationIssue['path'];

/** A relation whose two ends are distinct models, the only ones `parse` gets. */
interface LinkedRelation {
  index: number;
  kind: RelationKind;
  from: Model;
  to: Model;
}

/**
 * Checks that a project is consistent before generation, without generating
 * any file.
 *
 * @remarks
 * `generate` runs it first and returns its issues, if any. The builder runs it
 * alone after each change to show the issues on the canvas, and `apps/api`
 * runs it again on the saved project before an export (ADR-012).
 *
 * The project must already match `projectSchema`, so check it with
 * `projectSchema` first: this only checks what the schema cannot, across
 * items. Each issue points to the item to change, and names the other side
 * when two items collide. The checks are:
 *
 * - Two items (models, fields, relations) with the same `id`.
 * - A relation whose `from` or `to` is not a model id.
 * - A relation from a model to itself, or two relations between the same two
 *   models: not supported yet, the format has no relation name to tell them
 *   apart.
 * - An enum with the same value twice.
 * - A string or JSON default, keys included, with a NUL character, which
 *   PostgreSQL cannot store, or a broken Unicode character (an unpaired
 *   surrogate), which Prisma rejects.
 * - A date default with more than 3 decimals on the seconds: Prisma stores
 *   dates as `timestamp(3)`, so PostgreSQL would only keep the milliseconds.
 * - Two model names that are equal ignoring case (`User` and `user` both give
 *   `prisma.user`), or a generated enum named exactly like a model or another
 *   enum. Enums get no client delegate, so case alone does not make them clash.
 * - A model or generated enum name that Prisma reserves
 *   ({@link RESERVED_TYPE_NAMES}).
 * - Two fields of a model with the same name, counting the fields `parse`
 *   adds: the primary key `id`, the foreign keys and the relation fields.
 * - A generated enum name longer than 63 characters, or a name Prisma derives
 *   for a constraint, an index or a join table that would be: `<Model>_pkey`,
 *   `<Model>_<field>_key`, `<Model>_<key>_fkey`, `<Model>_<key>_idx`,
 *   `_<A>To<B>` and its `_AB_pkey`, `_B_index` and `_A_fkey`. Prisma and
 *   PostgreSQL would cut it, and two cut names can clash.
 * - Two of those names that are the same where PostgreSQL needs them unique:
 *   `A_b_c_key` is both the unique key of field `c` of `A_b` and of field
 *   `b_c` of `A`. Tables count too, since PostgreSQL keeps tables and indexes
 *   in one namespace: a model named `User_pkey` takes the name of the primary
 *   key of `User`.
 *
 * @param project - The project document, already checked with `projectSchema`.
 * @returns Every issue found, or an empty array if the project is valid.
 */
export function validate(project: Project): GenerationIssue[] {
  const { issues: relationIssues, linked } = checkRelations(project);
  return [
    ...duplicateIds(project),
    ...relationIssues,
    ...duplicateEnumValues(project),
    ...unstorableDefaults(project),
    ...typeNameIssues(project),
    ...fieldNameIssues(project, linked),
    ...derivedNameIssues(project, linked),
  ];
}

function duplicateIds(project: Project): GenerationIssue[] {
  const items: { id: string; path: Path }[] = [
    ...project.models.flatMap((model, m) => [
      { id: model.id, path: ['models', m, 'id'] },
      ...model.fields.map((field, f) => ({
        id: field.id,
        path: ['models', m, 'fields', f, 'id'],
      })),
    ]),
    ...project.relations.map((relation, r) => ({
      id: relation.id,
      path: ['relations', r, 'id'],
    })),
  ];
  return duplicates(items, (item) => item.id).map(([item]) =>
    issue(item.path, `Another item already has the id "${item.id}"`),
  );
}

function checkRelations(project: Project) {
  const modelsById = new Map(project.models.map((model) => [model.id, model]));
  const issues: GenerationIssue[] = [];
  const linked: LinkedRelation[] = [];

  project.relations.forEach((relation, index) => {
    const from = modelsById.get(relation.from);
    const to = modelsById.get(relation.to);
    for (const side of ['from', 'to'] as const) {
      if (!modelsById.has(relation[side])) {
        issues.push(
          issue(
            ['relations', index, side],
            `This relation points to a model that does not exist (id "${relation[side]}")`,
          ),
        );
      }
    }
    if (!from || !to) return;
    if (from === to) {
      issues.push(
        issue(
          ['relations', index],
          'A relation from a model to itself is not supported yet',
        ),
      );
      return;
    }
    linked.push({ index, kind: relation.kind, from, to });
  });

  const pairs = duplicates(linked, ({ from, to }) =>
    // JSON keeps the boundary between ids, which may contain spaces.
    JSON.stringify([from.id, to.id].sort()),
  );
  for (const [relation] of pairs) {
    issues.push(
      issue(
        ['relations', relation.index],
        `${relation.from.name} and ${relation.to.name} are already linked by another relation: two relations between the same models are not supported yet`,
      ),
    );
  }
  const duplicated = new Set(pairs.map(([relation]) => relation));
  return {
    issues,
    linked: linked.filter((relation) => !duplicated.has(relation)),
  };
}

function unstorableDefaults(project: Project): GenerationIssue[] {
  return project.models.flatMap((model, m) =>
    model.fields.flatMap((field, f) => {
      const path: Path = ['models', m, 'fields', f, 'defaultValue'];
      if (field.defaultValue === undefined) return [];
      if (field.type === 'string') return textIssues(field.defaultValue, path);
      if (field.type === 'json') return jsonIssues(field.defaultValue, path);
      if (field.type === 'date') return dateIssues(field.defaultValue, path);
      return [];
    }),
  );
}

/** Checks that a date default fits the milliseconds PostgreSQL keeps. */
function dateIssues(value: string, path: Path): GenerationIssue[] {
  return /\.\d{4,}Z$/.test(value)
    ? [
        issue(
          path,
          'The default value has more than 3 decimals on the seconds, but the database only keeps milliseconds',
        ),
      ]
    : [];
}

/** Checks every string of a JSON value, object keys included. */
function jsonIssues(value: unknown, path: Path): GenerationIssue[] {
  if (typeof value === 'string') return textIssues(value, path);
  if (Array.isArray(value)) {
    return value.flatMap((item, i) => jsonIssues(item, [...path, i]));
  }
  if (value !== null && typeof value === 'object') {
    return Object.entries(value).flatMap(([key, item]) => [
      ...textIssues(key, [...path, key], 'A key of the default value'),
      ...jsonIssues(item, [...path, key]),
    ]);
  }
  return [];
}

function textIssues(
  text: string,
  path: Path,
  subject = 'The default value',
): GenerationIssue[] {
  return [
    ...(text.includes('\0')
      ? [
          issue(
            path,
            `${subject} contains a NUL character, which PostgreSQL cannot store`,
          ),
        ]
      : []),
    ...(text.isWellFormed()
      ? []
      : [
          issue(
            path,
            `${subject} contains a broken Unicode character (an unpaired surrogate), which Prisma rejects`,
          ),
        ]),
  ];
}

function duplicateEnumValues(project: Project): GenerationIssue[] {
  return project.models.flatMap((model, m) =>
    model.fields.flatMap((field, f) => {
      if (field.type !== 'enum') return [];
      const values = field.enumValues.map((value, v) => ({ value, v }));
      return duplicates(values, ({ value }) => value).map(([{ value, v }]) =>
        issue(
          ['models', m, 'fields', f, 'enumValues', v],
          `The value ${value} appears twice`,
        ),
      );
    }),
  );
}

/** A model name, or the name of the enum generated for an `enum` field. */
interface TypeName {
  name: string;
  path: Path;
  /** `undefined` for a model, `<Model>.<field>` for a generated enum. */
  enumOf?: string;
}

function typeNameIssues(project: Project): GenerationIssue[] {
  const models: TypeName[] = project.models.map((model, m) => ({
    name: model.name,
    path: ['models', m, 'name'],
  }));
  const enums: TypeName[] = project.models.flatMap((model, m) =>
    model.fields.flatMap((field, f) =>
      field.type === 'enum'
        ? [
            {
              name: enumName(model.name, field.name),
              path: ['models', m, 'fields', f, 'name'],
              enumOf: `${model.name}.${field.name}`,
            },
          ]
        : [],
    ),
  );
  const types = [...models, ...enums];
  const subject = (type: TypeName) =>
    type.enumOf
      ? `The enum generated for ${type.enumOf} would be named "${type.name}"`
      : `This model is named "${type.name}"`;

  return [
    // Only models clash ignoring case: `User` and `user` both give
    // `prisma.user`.
    ...duplicates(models, (type) => type.name.toLowerCase()).map(
      ([type, first]) => {
        const ignoringCase =
          type.name === first.name
            ? ''
            : ' (model names are compared ignoring case)';
        return issue(
          type.path,
          `${subject(type)}, like the model ${first.name}${ignoringCase}`,
        );
      },
    ),
    // An enum clashes only with a type of exactly the same name.
    ...duplicates(types, (type) => type.name)
      .filter(([type, first]) => Boolean(type.enumOf ?? first.enumOf))
      .map(([type, first]) => {
        const other = first.enumOf
          ? `the enum generated for ${first.enumOf}`
          : `the model ${first.name}`;
        return issue(type.path, `${subject(type)}, like ${other}`);
      }),
    ...types
      .filter((type) => RESERVED_TYPE_NAMES.has(type.name))
      .map((type) =>
        issue(type.path, `${subject(type)}, a name Prisma reserves`),
      ),
    ...enums
      .filter((type) => type.name.length > projectLimits.identifierLength)
      .map((type) =>
        issue(type.path, `${subject(type)}, ${tooLong(type.name)}`),
      ),
  ];
}

/** A field of a model, as `parse` will create it. */
interface FieldName {
  name: string;
  path: Path;
  origin: 'primary key' | 'field' | 'foreign key' | 'relation field';
  relation?: LinkedRelation;
}

function fieldNameIssues(
  project: Project,
  linked: LinkedRelation[],
): GenerationIssue[] {
  const fieldsByModel = new Map<Model, FieldName[]>(
    project.models.map((model, m) => [
      model,
      [{ name: PRIMARY_KEY_NAME, path: ['models', m], origin: 'primary key' }],
    ]),
  );
  const add = (model: Model, field: FieldName) =>
    fieldsByModel.get(model)?.push(field);

  // Generated fields come before the user's fields, so that a collision
  // points to the user's field, the one that can be renamed.
  for (const relation of linked) {
    const { from, to, index, kind } = relation;
    const names = relationNames(kind, from.name, to.name);
    const generated = (name: string, origin: FieldName['origin']) => ({
      name,
      path: ['relations', index],
      origin,
      relation,
    });
    add(from, generated(names.from, 'relation field'));
    add(to, generated(names.to, 'relation field'));
    if (names.foreignKey) add(to, generated(names.foreignKey, 'foreign key'));
  }
  project.models.forEach((model, m) =>
    model.fields.forEach((field, f) =>
      add(model, {
        name: field.name,
        path: ['models', m, 'fields', f, 'name'],
        origin: 'field',
      }),
    ),
  );

  return project.models.flatMap((model) => {
    const fields = fieldsByModel.get(model) ?? [];
    const clashes = duplicates(fields, (field) => field.name).map(
      ([field, first]) =>
        issue(
          field.path,
          `${model.name} would have two fields named "${field.name}": ${describeField(field, 'this')} and ${describeField(first, 'other')}`,
        ),
    );
    return clashes;
  });
}

/** A name Prisma derives for a table, a constraint or an index. */
interface DerivedName {
  name: string;
  /** The item to change, and how the message names it. */
  path: Path;
  kind: string;
  owner: { self: string; other: string };
  /** Whether PostgreSQL needs it unique across the schema (tables, indexes). */
  global: boolean;
}

/**
 * Every name Prisma derives, with Prisma's default naming (measured). The
 * longest names of an item come first, so the issue `derivedNameIssues`
 * reports for a name that is too long gives the whole cut the item needs.
 */
function derivedNames(
  project: Project,
  linked: LinkedRelation[],
): DerivedName[] {
  const names: DerivedName[] = [];
  project.models.forEach((model, m) => {
    const owner = { self: 'this model', other: `the model ${model.name}` };
    const path: Path = ['models', m, 'name'];
    names.push(
      {
        name: `${model.name}_pkey`,
        path,
        kind: 'primary key',
        owner,
        global: true,
      },
      { name: model.name, path, kind: 'table', owner, global: true },
    );
    model.fields.forEach((field, f) => {
      if (!field.unique) return;
      names.push({
        name: `${model.name}_${field.name}_key`,
        path: ['models', m, 'fields', f, 'name'],
        kind: 'unique key',
        owner: {
          self: 'this field',
          other: `the field ${model.name}.${field.name}`,
        },
        global: true,
      });
    });
  });
  for (const relation of linked) {
    const { from, to, index, kind } = relation;
    const at = (name: string, what: string, global: boolean): DerivedName => ({
      name,
      path: ['relations', index],
      kind: what,
      owner: {
        self: 'this relation',
        other: `the relation ${from.name} → ${to.name}`,
      },
      global,
    });
    const { foreignKey } = relationNames(kind, from.name, to.name);
    if (foreignKey) {
      const prefix = `${to.name}_${foreignKey}`;
      names.push(at(`${prefix}_fkey`, 'foreign key constraint', false));
      names.push(
        kind === 'one-to-one'
          ? at(`${prefix}_key`, 'unique key', true)
          : at(`${prefix}_idx`, 'index', true),
      );
    } else {
      // Prisma sorts the model names by code point, like `sort()` does here.
      const table = `_${[from.name, to.name].sort().join('To')}`;
      names.push(
        at(`${table}_AB_pkey`, 'join table primary key', true),
        at(`${table}_B_index`, 'join table index', true),
        at(`${table}_A_fkey`, 'join table foreign key constraint', false),
        at(`${table}_B_fkey`, 'join table foreign key constraint', false),
        at(table, 'join table', true),
      );
    }
  }
  return names;
}

function derivedNameIssues(
  project: Project,
  linked: LinkedRelation[],
): GenerationIssue[] {
  const names = derivedNames(project, linked);
  const limit = projectLimits.identifierLength;
  // One issue per item, for the first of its names that fails.
  const reported = new Set<string>();
  const firstForItem = (derived: DerivedName) => {
    const item = JSON.stringify(derived.path);
    if (reported.has(item)) return false;
    reported.add(item);
    return true;
  };
  const tooLongNames = names.filter(
    (derived) => derived.name.length > limit && firstForItem(derived),
  );
  const clashes = duplicates(
    names.filter((derived) => derived.global && derived.name.length <= limit),
    (derived) => derived.name,
  ).filter(([derived]) => firstForItem(derived));
  return [
    ...tooLongNames.map((derived) =>
      issue(
        derived.path,
        `Prisma would name the ${derived.kind} of ${derived.owner.self} "${derived.name}", ${tooLong(derived.name)}`,
      ),
    ),
    ...clashes.map(([derived, first]) =>
      issue(
        derived.path,
        `Prisma would name the ${derived.kind} of ${derived.owner.self} "${derived.name}", like the ${first.kind} of ${first.owner.other}`,
      ),
    ),
  ];
}

function describeField(field: FieldName, which: 'this' | 'other'): string {
  const relation = field.relation
    ? `the relation ${field.relation.from.name} → ${field.relation.to.name}`
    : '';
  switch (field.origin) {
    case 'primary key':
      return 'the primary key the generator adds';
    case 'field':
      return which === 'this' ? 'this field' : 'another field';
    case 'foreign key':
    case 'relation field':
      return which === 'this'
        ? `the ${field.origin} of this relation`
        : `the ${field.origin} of ${relation}`;
  }
}

function tooLong(name: string): string {
  return `${name.length} characters long, over the ${projectLimits.identifierLength} PostgreSQL allows`;
}

/**
 * Returns each item whose key was already seen, with the first item that had
 * that key.
 */
function duplicates<T>(items: T[], key: (item: T) => string): [T, T][] {
  const firstByKey = new Map<string, T>();
  const pairs: [T, T][] = [];
  for (const item of items) {
    const first = firstByKey.get(key(item));
    if (first === undefined) firstByKey.set(key(item), item);
    else pairs.push([item, first]);
  }
  return pairs;
}

function issue(path: Path, message: string): GenerationIssue {
  return { path, message };
}
