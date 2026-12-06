import { databaseObjects, generate } from '@brume/generator';
import type { Project } from '@brume/shared';
import { blogProject, shopProject } from '@brume/shared/fixtures';
import { describe, expect, it } from 'vitest';
import { migrateDiff } from './prismaCli.js';
import { renameSql } from './renames.js';

/** `project` with the changes of `rename`, as SQL renames. */
function renames(project: Project, rename: (copy: Project) => void) {
  const renamed = structuredClone(project);
  rename(renamed);
  return renameSql(databaseObjects(project), databaseObjects(renamed));
}

describe('renameSql', () => {
  it('writes nothing when no name changes', () => {
    expect(renames(blogProject, () => {})).toEqual([]);
  });

  it('renames a model with every name Prisma derives from it', () => {
    expect(
      renames(blogProject, (copy) => (copy.models[1].name = 'Article')),
    ).toEqual([
      'ALTER TABLE "Post" RENAME TO "Article";',
      'ALTER INDEX "Post_pkey" RENAME TO "Article_pkey";',
      'ALTER INDEX "Post_userId_idx" RENAME TO "Article_userId_idx";',
      'ALTER INDEX "Comment_postId_idx" RENAME TO "Comment_articleId_idx";',
      'ALTER TABLE "Comment" RENAME COLUMN "postId" TO "articleId";',
      'ALTER TABLE "Article" RENAME CONSTRAINT "Post_userId_fkey" TO "Article_userId_fkey";',
      'ALTER TABLE "Comment" RENAME CONSTRAINT "Comment_postId_fkey" TO "Comment_articleId_fkey";',
    ]);
  });

  it('renames an enum field with its enum type', () => {
    expect(
      renames(shopProject, (copy) => (copy.models[0].fields[1].name = 'kind')),
    ).toEqual([
      'ALTER TYPE "UserRole" RENAME TO "UserKind";',
      'ALTER TABLE "User" RENAME COLUMN "role" TO "kind";',
    ]);
  });

  it('goes through a temporary name when two fields swap their names', () => {
    expect(
      renames(blogProject, (copy) => {
        const [title, content] = copy.models[1].fields;
        [title.name, content.name] = [content.name, title.name];
      }),
    ).toEqual([
      'ALTER TABLE "Post" RENAME COLUMN "title" TO "brume_rename_1";',
      'ALTER TABLE "Post" RENAME COLUMN "content" TO "title";',
      'ALTER TABLE "Post" RENAME COLUMN "brume_rename_1" TO "content";',
    ]);
  });

  it('swaps the columns of a join table when a rename changes the order of its models', () => {
    // `Category` sorts before `Product`, `Shelf` after it.
    expect(
      renames(shopProject, (copy) => (copy.models[3].name = 'Shelf')),
    ).toEqual([
      'ALTER TABLE "_CategoryToProduct" DROP CONSTRAINT "_CategoryToProduct_AB_pkey";',
      'DROP INDEX "_CategoryToProduct_B_index";',
      'ALTER TABLE "Category" RENAME TO "Shelf";',
      'ALTER INDEX "Category_pkey" RENAME TO "Shelf_pkey";',
      'ALTER INDEX "Category_name_key" RENAME TO "Shelf_name_key";',
      'ALTER TABLE "_CategoryToProduct" RENAME TO "_ProductToShelf";',
      'ALTER TABLE "_ProductToShelf" RENAME COLUMN "B" TO "brume_rename_1";',
      'ALTER TABLE "_ProductToShelf" RENAME COLUMN "A" TO "B";',
      'ALTER TABLE "_ProductToShelf" RENAME COLUMN "brume_rename_1" TO "A";',
      'ALTER TABLE "_ProductToShelf" RENAME CONSTRAINT "_CategoryToProduct_B_fkey" TO "_ProductToShelf_A_fkey";',
      'ALTER TABLE "_ProductToShelf" RENAME CONSTRAINT "_CategoryToProduct_A_fkey" TO "_ProductToShelf_B_fkey";',
      'ALTER TABLE "_ProductToShelf" ADD CONSTRAINT "_ProductToShelf_AB_pkey" PRIMARY KEY ("A", "B");',
      'CREATE INDEX "_ProductToShelf_B_index" ON "_ProductToShelf"("B");',
    ]);
  });

  it('refuses two lists that do not come from the same items', () => {
    const fewer = structuredClone(blogProject);
    fewer.models[2].fields = [];

    expect(() =>
      renameSql(databaseObjects(blogProject), databaseObjects(fewer)),
    ).toThrow('No match for the database object field:comment-body');
  });
});

describe('databaseObjects', () => {
  it.each([
    ['blog', blogProject],
    ['shop', shopProject],
  ])(
    'names every object of the %s project like Prisma does',
    async (_name, project) => {
      const result = await generate(project);
      const schema = result.ok
        ? result.files.find(({ path }) => path === 'prisma/schema.prisma')
        : undefined;
      const sql = (await migrateDiff(undefined, schema?.content ?? '')) ?? '';

      // Every table, type, constraint and index Prisma creates…
      const created = [
        ...sql.matchAll(
          /(?:CREATE (?:TABLE|TYPE|UNIQUE INDEX|INDEX)|CONSTRAINT) "([^"]+)"/g,
        ),
      ].map(([, name]) => name);
      const names = databaseObjects(project)
        .filter(({ kind }) => !kind.endsWith('column'))
        .map(({ name }) => name);
      expect(names.toSorted()).toEqual(created.toSorted());
      // …and every column, in its table.
      for (const column of databaseObjects(project).filter(({ kind }) =>
        kind.endsWith('column'),
      )) {
        expect(sql).toContain(`"${column.name}"`);
      }
    },
    60_000,
  );
});
