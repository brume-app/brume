import type { Field, Project } from '@brume/shared';
import { blogProject, shopProject } from '@brume/shared/fixtures';
import { beforeAll, describe, expect, it } from 'vitest';
import { riskyChanges } from './changes.js';
import { type ExportSnapshot, planExport } from './migrations.js';

/** Each `prisma migrate diff` takes about a second. */
const PRISMA_TIMEOUT_MS = 60_000;

/** A copy of `project`, changed by `change`. */
function changed(project: Project, change: (copy: Project) => void): Project {
  const copy = structuredClone(project);
  change(copy);
  return copy;
}

function fieldOf(project: Project, fieldId: string): Field {
  for (const model of project.models) {
    const field = model.fields.find(({ id }) => id === fieldId);
    if (field) return field;
  }
  throw new Error(`No field ${fieldId}`);
}

function relationOf(project: Project, relationId: string) {
  const relation = project.relations.find(({ id }) => id === relationId);
  if (!relation) throw new Error(`No relation ${relationId}`);
  return relation;
}

/** The ids of the changes, by list. */
function ids(previous: Project, project: Project) {
  const { dataLoss, warnings } = riskyChanges(previous, project);
  return {
    dataLoss: dataLoss.map(({ id }) => id),
    warnings: warnings.map(({ id }) => id),
  };
}

const removeComment = (copy: Project) => {
  copy.models = copy.models.filter(({ id }) => id !== 'comment');
  copy.relations = copy.relations.filter(({ to }) => to !== 'comment');
};
const removeContent = (copy: Project) => {
  copy.models[1].fields = copy.models[1].fields.filter(
    ({ id }) => id !== 'post-content',
  );
};
const contentToNumber = (copy: Project) => {
  Object.assign(fieldOf(copy, 'post-content'), { type: 'number' });
};
const removeUserPosts = (copy: Project) => {
  copy.relations = copy.relations.filter(({ id }) => id !== 'user-posts');
};
const userPostsTo =
  (kind: 'one-to-one' | 'many-to-many') => (copy: Project) => {
    relationOf(copy, 'user-posts').kind = kind;
  };
const swapUserProfile = (copy: Project) => {
  const relation = relationOf(copy, 'user-profile');
  [relation.from, relation.to] = [relation.to, relation.from];
};
const swapProductCategories = (copy: Project) => {
  const relation = relationOf(copy, 'product-categories');
  [relation.from, relation.to] = [relation.to, relation.from];
};
const productCategoriesToOneToMany = (copy: Project) => {
  relationOf(copy, 'product-categories').kind = 'one-to-many';
};
const userProfileToOneToMany = (copy: Project) => {
  relationOf(copy, 'user-profile').kind = 'one-to-many';
};
const renames = (copy: Project) => {
  copy.models[0].name = 'Author';
  fieldOf(copy, 'post-title').name = 'headline';
};
const publishedAtToString = (copy: Project) => {
  Object.assign(fieldOf(copy, 'post-published-at'), { type: 'string' });
};

describe('riskyChanges', () => {
  it('finds nothing when nothing changes', () => {
    expect(riskyChanges(blogProject, blogProject)).toEqual({
      dataLoss: [],
      warnings: [],
    });
  });

  it('finds nothing for renames, new items and a type change done in place', () => {
    const project = changed(blogProject, (copy) => {
      renames(copy);
      publishedAtToString(copy);
      copy.models[0].fields.push({
        id: 'user-bio',
        name: 'bio',
        type: 'string',
        required: false,
        unique: false,
      });
      copy.models.push({ id: 'tag', name: 'Tag', fields: [] });
      copy.relations.push({
        id: 'post-tags',
        from: 'post',
        to: 'tag',
        kind: 'many-to-many',
      });
    });

    expect(riskyChanges(blogProject, project)).toEqual({
      dataLoss: [],
      warnings: [],
    });
  });

  it('describes a removed model, with the links of its relations', () => {
    expect(
      riskyChanges(blogProject, changed(blogProject, removeComment)).dataLoss,
    ).toEqual([
      {
        id: 'model-removed:comment',
        kind: 'model-removed',
        modelId: 'comment',
        message: 'Deletes the Comment table and every row in it',
      },
      {
        id: 'relation-removed:post-comments',
        kind: 'relation-removed',
        relationId: 'post-comments',
        message: 'Deletes the links of the relation between Post and Comment',
      },
      {
        id: 'relation-removed:user-comments',
        kind: 'relation-removed',
        relationId: 'user-comments',
        message: 'Deletes the links of the relation between User and Comment',
      },
    ]);
  });

  it('describes a removed field with its last exported name', () => {
    const project = changed(blogProject, (copy) => {
      removeContent(copy);
      copy.models[1].name = 'Article';
    });

    expect(riskyChanges(blogProject, project).dataLoss).toEqual([
      {
        id: 'field-removed:post-content',
        kind: 'field-removed',
        modelId: 'post',
        fieldId: 'post-content',
        message: 'Deletes the content column of Article and its values',
      },
    ]);
  });

  it('describes a field whose type change creates its column again', () => {
    expect(
      riskyChanges(blogProject, changed(blogProject, contentToNumber)).dataLoss,
    ).toEqual([
      {
        id: 'field-recreated:post-content',
        kind: 'field-recreated',
        modelId: 'post',
        fieldId: 'post-content',
        message:
          'Post.content changes from string to number, so its column is created again: its values are deleted',
      },
    ]);
  });

  it('lists each removed enum value on its own', () => {
    const project = changed(shopProject, (copy) => {
      Object.assign(fieldOf(copy, 'product-status'), {
        enumValues: ['PUBLISHED', 'SOLD_OUT'],
      });
    });

    expect(riskyChanges(shopProject, project).dataLoss).toEqual([
      expect.objectContaining({
        id: 'enum-value-removed:product-status:DRAFT',
        message:
          'Removes DRAFT from Product.status: the migration fails while a row still holds it, so those rows must change first',
      }),
      expect.objectContaining({
        id: 'enum-value-removed:product-status:ARCHIVED',
      }),
    ]);
  });

  it('lists an enum that becomes a string as a column created again', () => {
    const project = changed(shopProject, (copy) => {
      const { id, name, required, unique } = fieldOf(copy, 'product-status');
      copy.models[2].fields[3] = { id, name, type: 'string', required, unique };
    });

    expect(ids(shopProject, project).dataLoss).toEqual([
      'field-recreated:product-status',
    ]);
  });

  it.each([
    [
      'a removed relation',
      blogProject,
      removeUserPosts,
      'relation-removed:user-posts',
    ],
    [
      'a one-to-many that becomes many-to-many',
      blogProject,
      userPostsTo('many-to-many'),
      'relation-moved:user-posts',
    ],
    [
      'a many-to-many that becomes one-to-many',
      shopProject,
      productCategoriesToOneToMany,
      'relation-moved:product-categories',
    ],
    [
      'a one-to-one whose models swap',
      shopProject,
      swapUserProfile,
      'relation-moved:user-profile',
    ],
  ])('loses the links of %s', (_name, previous, change, id) => {
    expect(ids(previous, changed(previous, change)).dataLoss).toEqual([id]);
  });

  it.each([
    [
      'a one-to-one that becomes one-to-many',
      shopProject,
      userProfileToOneToMany,
    ],
    ['a many-to-many whose models swap', shopProject, swapProductCategories],
  ])('keeps the links of %s', (_name, previous, change) => {
    expect(ids(previous, changed(previous, change))).toEqual({
      dataLoss: [],
      warnings: [],
    });
  });

  it('warns that a relation that becomes one-to-one fails on several links', () => {
    const project = changed(blogProject, userPostsTo('one-to-one'));

    expect(riskyChanges(blogProject, project)).toEqual({
      dataLoss: [],
      warnings: [
        {
          id: 'relation-unique-added:user-posts',
          kind: 'relation-unique-added',
          relationId: 'user-posts',
          message:
            'The relation between User and Post becomes one-to-one: the migration fails if a User is linked to several Post',
        },
      ],
    });
  });

  it('warns that a field that becomes unique fails on duplicates', () => {
    const project = changed(blogProject, (copy) => {
      fieldOf(copy, 'post-title').unique = true;
    });

    expect(riskyChanges(blogProject, project).warnings).toEqual([
      {
        id: 'unique-added:post-title',
        kind: 'unique-added',
        modelId: 'post',
        fieldId: 'post-title',
        message:
          'Post.title becomes unique: the migration fails if two rows hold the same value',
      },
    ]);
  });

  it('warns that a field that becomes required and unique fails on a row without a value', () => {
    const project = changed(blogProject, (copy) => {
      Object.assign(fieldOf(copy, 'post-content'), {
        required: true,
        unique: true,
      });
    });

    expect(ids(blogProject, project)).toEqual({
      dataLoss: [],
      warnings: ['unique-added:post-content', 'required-added:post-content'],
    });
  });

  it('lists a field moved to another model as removed from the first one', () => {
    const project = changed(blogProject, (copy) => {
      const [content] = copy.models[1].fields.splice(1, 1);
      copy.models[2].fields.push(content);
    });

    expect(ids(blogProject, project).dataLoss).toEqual([
      'field-removed:post-content',
    ]);
  });
});

describe('riskyChanges, against the SQL Prisma writes', () => {
  const exported = new Map<Project, ExportSnapshot>();

  beforeAll(async () => {
    for (const project of [blogProject, shopProject]) {
      const { schema } = await planExport(undefined, project);
      exported.set(project, { document: project, schema });
    }
  }, PRISMA_TIMEOUT_MS);

  it.each([
    ['a removed model', blogProject, removeComment],
    ['a removed field', blogProject, removeContent],
    [
      'a type change that creates the column again',
      blogProject,
      contentToNumber,
    ],
    ['a removed relation', blogProject, removeUserPosts],
    [
      'a one-to-many that becomes many-to-many',
      blogProject,
      userPostsTo('many-to-many'),
    ],
    [
      'a many-to-many that becomes one-to-many',
      shopProject,
      productCategoriesToOneToMany,
    ],
    ['a one-to-one whose models swap', shopProject, swapUserProfile],
    ['renames', blogProject, renames],
    ['a type change done in place', blogProject, publishedAtToString],
    [
      'a one-to-many that becomes one-to-one',
      blogProject,
      userPostsTo('one-to-one'),
    ],
    [
      'a one-to-one that becomes one-to-many',
      shopProject,
      userProfileToOneToMany,
    ],
    ['a many-to-many whose models swap', shopProject, swapProductCategories],
  ])(
    'lists %s as data loss only when Prisma drops a table or a column',
    async (_name, previous, change) => {
      const project = changed(previous, change);
      const { dataLoss } = riskyChanges(previous, project);

      const { migrations } = await planExport(exported.get(previous), project, {
        confirmed: dataLoss.map(({ id }) => id),
      });
      const sql = migrations.map((migration) => migration.sql).join('\n');

      expect(dataLoss.length > 0).toBe(/^DROP TABLE|DROP COLUMN/m.test(sql));
    },
    PRISMA_TIMEOUT_MS,
  );
});
