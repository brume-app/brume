import type { Field, Project } from '@brume/shared';
import { describe, expect, it } from 'vitest';
import { databaseObjects } from './databaseObjects.js';

const field = (id: string, name: string, extra: Partial<Field> = {}) =>
  ({
    id,
    name,
    type: 'string',
    required: false,
    unique: false,
    ...extra,
  }) as Field;

/** Authors write books (one-to-many), have a profile (one-to-one), and books have tags (many-to-many). */
const library: Project = {
  version: 1,
  name: 'Library',
  models: [
    {
      id: 'm-author',
      name: 'Author',
      fields: [
        field('f-email', 'email', { unique: true }),
        field('f-role', 'role', {
          type: 'enum',
          enumValues: ['WRITER', 'EDITOR'],
        }),
      ],
    },
    { id: 'm-book', name: 'Book', fields: [field('f-title', 'title')] },
    { id: 'm-profile', name: 'Profile', fields: [] },
    { id: 'm-tag', name: 'Tag', fields: [] },
  ],
  relations: [
    { id: 'r-books', from: 'm-author', to: 'm-book', kind: 'one-to-many' },
    { id: 'r-profile', from: 'm-author', to: 'm-profile', kind: 'one-to-one' },
    { id: 'r-tags', from: 'm-book', to: 'm-tag', kind: 'many-to-many' },
  ],
  layout: {},
};

const namesByKey = (project: Project) =>
  Object.fromEntries(
    databaseObjects(project).map(({ key, name }) => [key, name]),
  );

describe('databaseObjects', () => {
  it('lists every object Prisma creates, keyed by the ids of the items', () => {
    expect(databaseObjects(library)).toEqual([
      { key: 'model:m-author', kind: 'table', name: 'Author' },
      {
        key: 'model:m-author:primary-key',
        kind: 'primary-key',
        name: 'Author_pkey',
        table: 'model:m-author',
      },
      {
        key: 'model:m-author:column:id',
        kind: 'column',
        name: 'id',
        table: 'model:m-author',
      },
      {
        key: 'field:f-email',
        kind: 'column',
        name: 'email',
        table: 'model:m-author',
      },
      {
        key: 'field:f-email:unique-key',
        kind: 'unique-key',
        name: 'Author_email_key',
        table: 'model:m-author',
      },
      {
        key: 'field:f-role',
        kind: 'column',
        name: 'role',
        table: 'model:m-author',
      },
      { key: 'field:f-role:enum', kind: 'enum', name: 'AuthorRole' },
      { key: 'model:m-book', kind: 'table', name: 'Book' },
      {
        key: 'model:m-book:primary-key',
        kind: 'primary-key',
        name: 'Book_pkey',
        table: 'model:m-book',
      },
      {
        key: 'model:m-book:column:id',
        kind: 'column',
        name: 'id',
        table: 'model:m-book',
      },
      {
        key: 'field:f-title',
        kind: 'column',
        name: 'title',
        table: 'model:m-book',
      },
      { key: 'model:m-profile', kind: 'table', name: 'Profile' },
      {
        key: 'model:m-profile:primary-key',
        kind: 'primary-key',
        name: 'Profile_pkey',
        table: 'model:m-profile',
      },
      {
        key: 'model:m-profile:column:id',
        kind: 'column',
        name: 'id',
        table: 'model:m-profile',
      },
      { key: 'model:m-tag', kind: 'table', name: 'Tag' },
      {
        key: 'model:m-tag:primary-key',
        kind: 'primary-key',
        name: 'Tag_pkey',
        table: 'model:m-tag',
      },
      {
        key: 'model:m-tag:column:id',
        kind: 'column',
        name: 'id',
        table: 'model:m-tag',
      },
      {
        key: 'relation:r-books',
        kind: 'column',
        name: 'authorId',
        table: 'model:m-book',
      },
      {
        key: 'relation:r-books:foreign-key',
        kind: 'foreign-key',
        name: 'Book_authorId_fkey',
        table: 'model:m-book',
      },
      {
        key: 'relation:r-books:index',
        kind: 'index',
        name: 'Book_authorId_idx',
        table: 'model:m-book',
      },
      {
        key: 'relation:r-profile',
        kind: 'column',
        name: 'authorId',
        table: 'model:m-profile',
      },
      {
        key: 'relation:r-profile:foreign-key',
        kind: 'foreign-key',
        name: 'Profile_authorId_fkey',
        table: 'model:m-profile',
      },
      {
        key: 'relation:r-profile:unique-key',
        kind: 'unique-key',
        name: 'Profile_authorId_key',
        table: 'model:m-profile',
      },
      { key: 'relation:r-tags', kind: 'join-table', name: '_BookToTag' },
      {
        key: 'relation:r-tags:column:m-book',
        kind: 'join-column',
        name: 'A',
        table: 'relation:r-tags',
      },
      {
        key: 'relation:r-tags:column:m-tag',
        kind: 'join-column',
        name: 'B',
        table: 'relation:r-tags',
      },
      {
        key: 'relation:r-tags:primary-key:m-book',
        kind: 'join-primary-key',
        name: '_BookToTag_AB_pkey',
        table: 'relation:r-tags',
      },
      {
        key: 'relation:r-tags:index:m-tag',
        kind: 'join-index',
        name: '_BookToTag_B_index',
        table: 'relation:r-tags',
      },
      {
        key: 'relation:r-tags:foreign-key:m-book',
        kind: 'join-foreign-key',
        name: '_BookToTag_A_fkey',
        table: 'relation:r-tags',
      },
      {
        key: 'relation:r-tags:foreign-key:m-tag',
        kind: 'join-foreign-key',
        name: '_BookToTag_B_fkey',
        table: 'relation:r-tags',
      },
    ]);
  });

  it('keeps the keys and changes the derived names when a model is renamed', () => {
    const renamed = structuredClone(library);
    renamed.models[0].name = 'Writer';

    expect(namesByKey(renamed)).toMatchObject({
      'model:m-author': 'Writer',
      'model:m-author:primary-key': 'Writer_pkey',
      'field:f-email:unique-key': 'Writer_email_key',
      'field:f-role:enum': 'WriterRole',
      'relation:r-books': 'writerId',
      'relation:r-books:foreign-key': 'Book_writerId_fkey',
      'relation:r-books:index': 'Book_writerId_idx',
      'relation:r-profile:unique-key': 'Profile_writerId_key',
    });
  });

  it('moves the primary key and the index of a join table when a rename swaps its columns', () => {
    const renamed = structuredClone(library);
    // `Tag` sorts after `Book`, `Atlas` before it.
    renamed.models[3].name = 'Atlas';

    const keys = namesByKey(renamed);

    expect(keys).toMatchObject({
      'relation:r-tags': '_AtlasToBook',
      'relation:r-tags:column:m-tag': 'A',
      'relation:r-tags:column:m-book': 'B',
      'relation:r-tags:primary-key:m-tag': '_AtlasToBook_AB_pkey',
      'relation:r-tags:index:m-book': '_AtlasToBook_B_index',
      'relation:r-tags:foreign-key:m-tag': '_AtlasToBook_A_fkey',
      'relation:r-tags:foreign-key:m-book': '_AtlasToBook_B_fkey',
    });
    expect(keys).not.toHaveProperty('relation:r-tags:primary-key:m-book');
    expect(keys).not.toHaveProperty('relation:r-tags:index:m-tag');
  });
});
