import type { Field, Model, Project, Relation } from '@brume/shared';
import { blogProject, shopProject } from '@brume/shared/fixtures';
import { describe, expect, it } from 'vitest';
import { validate } from './validate';

/** A copy of a sample project, modified by `change`. */
function variant(project: Project, change: (copy: Project) => void): Project {
  const copy = structuredClone(project);
  change(copy);
  return copy;
}

const stringField = (id: string, name: string): Field => ({
  id,
  name,
  type: 'string',
  required: false,
  unique: false,
});

const enumField = (id: string, name: string, enumValues: string[]): Field => ({
  id,
  name,
  type: 'enum',
  required: false,
  unique: false,
  enumValues,
});

const model = (id: string, name: string, fields: Field[] = []): Model => ({
  id,
  name,
  fields,
});

const relation = (
  id: string,
  from: string,
  to: string,
  kind: Relation['kind'] = 'one-to-many',
): Relation => ({ id, from, to, kind });

describe('validate', () => {
  it.each([
    ['blog', blogProject],
    ['shop', shopProject],
  ])('finds no issue in the %s sample project', (_name, project) => {
    expect(validate(project)).toEqual([]);
  });

  it('returns every issue at once', () => {
    const project = variant(blogProject, (copy) => {
      copy.models.push(model('user-2', 'user'));
      copy.relations[0].to = 'ghost';
      copy.models[1].fields.push(stringField('post-title-2', 'title'));
    });

    expect(validate(project)).toEqual([
      {
        path: ['relations', 0, 'to'],
        message:
          'This relation points to a model that does not exist (id "ghost")',
      },
      {
        path: ['models', 3, 'name'],
        message:
          'This model is named "user", like the model User (model names are compared ignoring case)',
      },
      {
        path: ['models', 1, 'fields', 4, 'name'],
        message:
          'Post would have two fields named "title": this field and another field',
      },
    ]);
  });
});

describe('validate ids', () => {
  it.each([
    [
      'a model',
      (copy: Project) => copy.models.push(model('post', 'Tag')),
      ['models', 3, 'id'],
      'post',
    ],
    [
      'a field',
      (copy: Project) =>
        copy.models[2].fields.push(stringField('post-title', 'note')),
      ['models', 2, 'fields', 1, 'id'],
      'post-title',
    ],
    [
      'a relation',
      (copy: Project) => {
        copy.models.push(model('tag', 'Tag'));
        copy.relations.push(relation('user-posts', 'user', 'tag'));
      },
      ['relations', 3, 'id'],
      'user-posts',
    ],
  ])('reports %s reusing an id', (_item, change, path, id) => {
    expect(validate(variant(blogProject, change))).toEqual([
      { path, message: `Another item already has the id "${id}"` },
    ]);
  });
});

describe('validate relations', () => {
  it.each(['from', 'to'] as const)(
    'reports a relation whose %s is not a model',
    (side) => {
      const project = variant(blogProject, (copy) => {
        copy.relations[0][side] = 'ghost';
      });

      expect(validate(project)).toEqual([
        {
          path: ['relations', 0, side],
          message:
            'This relation points to a model that does not exist (id "ghost")',
        },
      ]);
    },
  );

  it('reports a relation from a model to itself', () => {
    const project = variant(blogProject, (copy) => {
      copy.relations.push(relation('user-users', 'user', 'user'));
    });

    expect(validate(project)).toEqual([
      {
        path: ['relations', 3],
        message: 'A relation from a model to itself is not supported yet',
      },
    ]);
  });

  it('tells apart pairs of model ids that contain spaces', () => {
    const project: Project = {
      version: 1,
      name: 'Spaces',
      models: [
        model('a', 'A'),
        model('b c', 'Bc'),
        model('a b', 'Ab'),
        model('c', 'C'),
      ],
      relations: [relation('a-bc', 'a', 'b c'), relation('ab-c', 'a b', 'c')],
      layout: {},
    };

    expect(validate(project)).toEqual([]);
  });

  it('reports a second relation between the same models, in either direction', () => {
    const project = variant(blogProject, (copy) => {
      copy.relations.push(relation('post-users', 'post', 'user'));
    });

    expect(validate(project)).toEqual([
      {
        path: ['relations', 3],
        message:
          'Post and User are already linked by another relation: two relations between the same models are not supported yet',
      },
    ]);
  });
});

describe('validate enum values', () => {
  it('reports an enum with the same value twice', () => {
    const project = variant(shopProject, (copy) => {
      const role = copy.models[0].fields[1];
      if (role.type === 'enum') role.enumValues.push('CUSTOMER');
    });

    expect(validate(project)).toEqual([
      {
        path: ['models', 0, 'fields', 1, 'enumValues', 2],
        message: 'The value CUSTOMER appears twice',
      },
    ]);
  });
});

describe('validate default values', () => {
  const nul = 'a\u0000b';
  const loneSurrogate = 'x\ud800';
  const nulMessage =
    'The default value contains a NUL character, which PostgreSQL cannot store';
  const surrogateMessage =
    'The default value contains a broken Unicode character (an unpaired surrogate), which Prisma rejects';

  it.each([
    ['a NUL character', nul, nulMessage],
    ['a broken Unicode character', loneSurrogate, surrogateMessage],
  ])('reports a string default with %s', (_case, defaultValue, message) => {
    const project = variant(blogProject, (copy) => {
      copy.models[1].fields[1] = {
        id: 'post-content',
        name: 'content',
        type: 'string',
        required: false,
        unique: false,
        defaultValue,
      };
    });

    expect(validate(project)).toEqual([
      { path: ['models', 1, 'fields', 1, 'defaultValue'], message },
    ]);
  });

  it('reports them anywhere in a JSON default, keys included', () => {
    const project = variant(shopProject, (copy) => {
      copy.models[1].fields[1] = {
        id: 'profile-preferences',
        name: 'preferences',
        type: 'json',
        required: false,
        unique: false,
        defaultValue: {
          theme: { name: nul, 'k\u0000': 1, 'x\ud800': 2 },
          tags: ['ok', loneSurrogate],
          'key\u0000': 1,
        },
      };
    });
    const at = (...rest: (string | number)[]) => [
      'models',
      1,
      'fields',
      1,
      'defaultValue',
      ...rest,
    ];

    expect(validate(project)).toEqual([
      { path: at('theme', 'name'), message: nulMessage },
      {
        path: at('theme', 'k\u0000'),
        message:
          'A key of the default value contains a NUL character, which PostgreSQL cannot store',
      },
      {
        path: at('theme', 'x\ud800'),
        message:
          'A key of the default value contains a broken Unicode character (an unpaired surrogate), which Prisma rejects',
      },
      { path: at('tags', 1), message: surrogateMessage },
      {
        path: at('key\u0000'),
        message:
          'A key of the default value contains a NUL character, which PostgreSQL cannot store',
      },
    ]);
  });

  it('accepts emoji and other well-formed characters', () => {
    const project = variant(shopProject, (copy) => {
      copy.models[1].fields[0] = {
        id: 'profile-bio',
        name: 'bio',
        type: 'string',
        required: false,
        unique: false,
        defaultValue: 'ok 👍 é 日本',
      };
      copy.models[1].fields[1] = {
        id: 'profile-preferences',
        name: 'preferences',
        type: 'json',
        required: false,
        unique: false,
        defaultValue: { mood: '👍', 日本: ['é'] },
      };
    });

    expect(validate(project)).toEqual([]);
  });

  /** The blog sample with a default on `Post.publishedAt`. */
  const publishedAtDefault = (defaultValue: string) =>
    variant(blogProject, (copy) => {
      copy.models[1].fields[3] = {
        id: 'post-published-at',
        name: 'publishedAt',
        type: 'date',
        required: false,
        unique: false,
        defaultValue,
      };
    });

  it.each([
    ['4', '2026-01-01T00:00:00.1234Z'],
    ['6', '2026-01-01T00:00:00.123456Z'],
    // Rejected too: the rule counts the decimals, not their value.
    ['6 zero-padded', '2026-01-01T00:00:00.123000Z'],
    ['9', '2026-01-01T00:00:00.123456789Z'],
  ])(
    'reports a date default with %s decimals on the seconds',
    (_count, defaultValue) => {
      expect(validate(publishedAtDefault(defaultValue))).toEqual([
        {
          path: ['models', 1, 'fields', 3, 'defaultValue'],
          message:
            'The default value has more than 3 decimals on the seconds, but the database only keeps milliseconds',
        },
      ]);
    },
  );

  it.each([
    'now',
    '2026-01-01T00:00:00Z',
    '2026-01-01T00:00:00.1Z',
    '2026-01-01T00:00:00.123Z',
  ])('accepts the date default %s', (defaultValue) => {
    expect(validate(publishedAtDefault(defaultValue))).toEqual([]);
  });
});

describe('validate model and enum names', () => {
  it('reports two models with the same name ignoring case', () => {
    const project = variant(blogProject, (copy) => {
      copy.models.push(model('user-2', 'user'));
    });

    expect(validate(project)).toEqual([
      {
        path: ['models', 3, 'name'],
        message:
          'This model is named "user", like the model User (model names are compared ignoring case)',
      },
    ]);
  });

  it('reports a generated enum named like a model', () => {
    const project = variant(shopProject, (copy) => {
      copy.models.push(model('user-role-model', 'UserRole'));
    });

    expect(validate(project)).toEqual([
      {
        path: ['models', 0, 'fields', 1, 'name'],
        message:
          'The enum generated for User.role would be named "UserRole", like the model UserRole',
      },
    ]);
  });

  it('compares an enum with a model exactly, since only models clash ignoring case', () => {
    const project = variant(shopProject, (copy) => {
      copy.models.push(model('userrole-model', 'Userrole'));
    });

    expect(validate(project)).toEqual([]);
  });

  it('reports two generated enums with the same name', () => {
    const project = variant(blogProject, (copy) => {
      copy.models[0].fields.push(
        enumField('user-role-type', 'roleType', ['A']),
      );
      copy.models.push(
        model('user-role', 'UserRole', [
          enumField('user-role-kind', 'type', ['B']),
        ]),
      );
    });

    expect(validate(project)).toEqual([
      {
        path: ['models', 3, 'fields', 0, 'name'],
        message:
          'The enum generated for UserRole.type would be named "UserRoleType", like the enum generated for User.roleType',
      },
    ]);
  });

  it.each(['String', 'PrismaClient', 'delete', 'using', 'Prisma'])(
    'reports a model named %s, which Prisma reserves',
    (name) => {
      const project = variant(blogProject, (copy) => {
        copy.models[2].name = name;
      });

      expect(validate(project)).toEqual([
        {
          path: ['models', 2, 'name'],
          message: `This model is named "${name}", a name Prisma reserves`,
        },
      ]);
    },
  );

  it('accepts a model named Date, which Prisma generates and compiles', () => {
    const project = variant(blogProject, (copy) => {
      copy.models[2].name = 'Date';
    });

    expect(validate(project)).toEqual([]);
  });

  it('reports a generated enum with a name Prisma reserves', () => {
    const project = variant(blogProject, (copy) => {
      copy.models.push(
        model('date', 'Date', [enumField('date-time', 'time', ['A'])]),
      );
    });

    expect(validate(project)).toEqual([
      {
        path: ['models', 3, 'fields', 0, 'name'],
        message:
          'The enum generated for Date.time would be named "DateTime", a name Prisma reserves',
      },
    ]);
  });

  it('reports a generated enum name longer than PostgreSQL allows', () => {
    const modelName = `L${'o'.repeat(40)}`;
    const fieldName = `k${'i'.repeat(29)}`;
    const project = variant(blogProject, (copy) => {
      copy.models.push(
        model('long', modelName, [enumField('long-kind', fieldName, ['A'])]),
      );
    });
    const generated = `${modelName}K${'i'.repeat(29)}`;

    expect(validate(project)).toEqual([
      {
        path: ['models', 3, 'fields', 0, 'name'],
        message: `The enum generated for ${modelName}.${fieldName} would be named "${generated}", 71 characters long, over the 63 PostgreSQL allows`,
      },
    ]);
  });
});

describe('validate field names', () => {
  it.each([
    [
      'another field',
      1,
      'title',
      'Post would have two fields named "title": this field and another field',
    ],
    [
      'the primary key',
      0,
      'id',
      'User would have two fields named "id": this field and the primary key the generator adds',
    ],
    [
      'a foreign key',
      1,
      'userId',
      'Post would have two fields named "userId": this field and the foreign key of the relation User → Post',
    ],
    [
      'a relation field',
      0,
      'posts',
      'User would have two fields named "posts": this field and the relation field of the relation User → Post',
    ],
  ])('reports a field named like %s', (_other, modelIndex, name, message) => {
    const project = variant(blogProject, (copy) => {
      copy.models[modelIndex].fields.push(stringField('new-field', name));
    });
    const fieldIndex = blogProject.models[modelIndex].fields.length;

    expect(validate(project)).toEqual([
      { path: ['models', modelIndex, 'fields', fieldIndex, 'name'], message },
    ]);
  });

  it('reports two relations that add a field with the same name', () => {
    const project = variant(blogProject, (copy) => {
      copy.models.push(model('person', 'Person'), model('people', 'People'));
      copy.relations.push(
        relation('user-persons', 'user', 'person'),
        relation('user-people', 'user', 'people', 'one-to-one'),
      );
    });

    expect(validate(project)).toEqual([
      {
        path: ['relations', 4],
        message:
          'User would have two fields named "people": the relation field of this relation and the relation field of the relation User → Person',
      },
    ]);
  });
});

describe('validate the names Prisma derives', () => {
  const long = (length: number) => `L${'o'.repeat(length - 1)}`;
  const tooLong = (name: string) =>
    `${name.length} characters long, over the 63 PostgreSQL allows`;

  it('accepts a model name of 58 characters, whose primary key fits', () => {
    const project = variant(blogProject, (copy) => {
      copy.models.push(model('long', long(58)));
    });

    expect(validate(project)).toEqual([]);
  });

  it('reports a model name whose primary key is longer than PostgreSQL allows', () => {
    const name = `${long(59)}_pkey`;
    const project = variant(blogProject, (copy) => {
      copy.models.push(model('long', long(59)));
    });

    expect(validate(project)).toEqual([
      {
        path: ['models', 3, 'name'],
        message: `Prisma would name the primary key of this model "${name}", ${tooLong(name)}`,
      },
    ]);
  });

  it('reports a unique field whose unique key is longer than PostgreSQL allows', () => {
    const fieldName = `e${'m'.repeat(54)}`;
    const name = `User_${fieldName}_key`;
    const project = variant(blogProject, (copy) => {
      copy.models[0].fields.push({
        ...stringField('user-long', fieldName),
        unique: true,
      } as Field);
    });

    expect(validate(project)).toEqual([
      {
        path: ['models', 0, 'fields', 2, 'name'],
        message: `Prisma would name the unique key of this field "${name}", ${tooLong(name)}`,
      },
    ]);
  });

  it('reports a relation whose foreign key constraint is longer than PostgreSQL allows', () => {
    const modelName = long(53);
    const name = `Post_l${'o'.repeat(52)}Id_fkey`;
    const project = variant(blogProject, (copy) => {
      copy.models.push(model('long', modelName));
      copy.relations.push(relation('long-posts', 'long', 'post'));
    });

    expect(validate(project)).toEqual([
      {
        path: ['relations', 3],
        message: `Prisma would name the foreign key constraint of this relation "${name}", ${tooLong(name)}`,
      },
    ]);
  });

  it('reports many-to-many relations whose join table constraints are longer than PostgreSQL allows', () => {
    // Two distinct join tables that Prisma would cut to the same constraint
    // names (measured on 7.10.1: `prisma validate` passes, the migration fails).
    const modelName = long(50);
    const tag = `_${modelName}ToTag_AB_pkey`;
    const topic = `_${modelName}ToTopic_AB_pkey`;
    const project = variant(blogProject, (copy) => {
      copy.models.push(
        model('long', modelName),
        model('tag', 'Tag'),
        model('topic', 'Topic'),
      );
      copy.relations.push(
        relation('long-tags', 'long', 'tag', 'many-to-many'),
        relation('long-topics', 'long', 'topic', 'many-to-many'),
      );
    });

    expect(validate(project)).toEqual([
      {
        path: ['relations', 3],
        message: `Prisma would name the join table primary key of this relation "${tag}", ${tooLong(tag)}`,
      },
      {
        path: ['relations', 4],
        message: `Prisma would name the join table primary key of this relation "${topic}", ${tooLong(topic)}`,
      },
    ]);
  });

  it('reports two unique keys that get the same name', () => {
    const project = variant(blogProject, (copy) => {
      copy.models.push(
        model('a-b', 'A_b', [
          { ...stringField('a-b-c', 'c'), unique: true } as Field,
        ]),
        model('a', 'A', [
          { ...stringField('a-b_c', 'b_c'), unique: true } as Field,
        ]),
      );
    });

    expect(validate(project)).toEqual([
      {
        path: ['models', 4, 'fields', 0, 'name'],
        message:
          'Prisma would name the unique key of this field "A_b_c_key", like the unique key of the field A_b.c',
      },
    ]);
  });

  it('reports a join table whose own name is too long with its longest name', () => {
    // `_<model>ToTag` is 64 characters, its primary key 72: the issue gives
    // the whole cut, not only the 1 character the join table needs.
    const modelName = long(58);
    const name = `_${modelName}ToTag_AB_pkey`;
    const project = variant(blogProject, (copy) => {
      copy.models.push(model('long', modelName), model('tag', 'Tag'));
      copy.relations.push(relation('long-tags', 'long', 'tag', 'many-to-many'));
    });

    expect(validate(project)).toEqual([
      {
        path: ['relations', 3],
        message: `Prisma would name the join table primary key of this relation "${name}", ${tooLong(name)}`,
      },
    ]);
  });

  it.each([
    ['User_pkey', 'the primary key of the model User'],
    ['User_email_key', 'the unique key of the field User.email'],
  ])(
    'reports a model whose table gets the name of an index: %s',
    (name, taken) => {
      const project = variant(blogProject, (copy) => {
        copy.models.push(model('clash', name));
      });

      expect(validate(project)).toEqual([
        {
          path: ['models', 3, 'name'],
          message: `Prisma would name the table of this model "${name}", like ${taken}`,
        },
      ]);
    },
  );

  it('reports a primary key that gets the name of a table', () => {
    const project = variant(blogProject, (copy) => {
      copy.models.push(model('tag-pkey', 'Tag_pkey'), model('tag', 'Tag'));
    });

    expect(validate(project)).toEqual([
      {
        path: ['models', 4, 'name'],
        message:
          'Prisma would name the primary key of this model "Tag_pkey", like the table of the model Tag_pkey',
      },
    ]);
  });

  it('reports one name clash per item, even when several of its names clash', () => {
    const project = variant(blogProject, (copy) => {
      copy.models.push(model('user-2', 'User'));
    });

    expect(validate(project)).toEqual([
      {
        path: ['models', 3, 'name'],
        message: 'This model is named "User", like the model User',
      },
      {
        path: ['models', 3, 'name'],
        message:
          'Prisma would name the primary key of this model "User_pkey", like the primary key of the model User',
      },
    ]);
  });
});
