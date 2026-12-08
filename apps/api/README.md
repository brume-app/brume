# @brume/api

The Brume backend API, built with NestJS ([ADR-008](../../docs/adr/008-nestjs-backend.md)). Its database is PostgreSQL, accessed through Prisma ([ADR-009](../../docs/adr/009-prisma-orm.md)).

## Local setup

To run the API in Docker with the rest of the stack, use `docker compose up` instead (see the [root README](../../README.md#running-locally)). The steps below run it on your machine.

Run these commands from the repository root.

1. Create your local environment file. The defaults work as is:

   ```sh
   cp .env.example .env
   ```

2. Start only PostgreSQL in Docker and wait until it accepts connections:

   ```sh
   docker compose up postgres -d --wait
   ```

3. Apply the migrations:

   ```sh
   pnpm --filter @brume/api db:deploy
   ```

4. Start the API in watch mode, on <http://localhost:3000>:

   ```sh
   pnpm --filter @brume/api dev
   ```

`pnpm install` generates the Prisma client into `src/generated/prisma`. This folder is not committed.

## Tests

The API tests send real HTTP requests to the app and run against PostgreSQL, like the API itself. Before running them, start the database and apply the migrations (steps 2 and 3 of the local setup), then run from the repository root:

```sh
pnpm test apps/api
```

The tests only delete the projects they create, so they can run against your local database without losing your data. The history test of the exports also creates empty databases named `brume_history_*`, and drops them at the end. In CI, the `checks` job starts its own PostgreSQL and applies the migrations before running them.

## Database scripts

| Script        | What it does                                                 |
| ------------- | ------------------------------------------------------------ |
| `db:deploy`   | Applies the committed migrations, without creating new ones  |
| `db:migrate`  | Creates a migration from the schema changes, then applies it |
| `db:generate` | Regenerates the Prisma client from `prisma/schema.prisma`    |

## Changing the schema

1. Edit `prisma/schema.prisma`.
2. Create and apply the migration, with a name that says what it does:

   ```sh
   pnpm --filter @brume/api db:migrate --name add_project_owner
   ```

3. Regenerate the client, since `db:migrate` does not do it:

   ```sh
   pnpm --filter @brume/api db:generate
   ```

4. Commit the schema and the new folder in `prisma/migrations` together.

Never edit a migration once it is merged: add a new one instead.

## Migrations of exported projects

Exported projects ship versioned migrations ([ADR-013](../../docs/adr/013-exported-database-migrations.md)). The API computes them in `src/exports`, around the generator, which stays a pure library ([ADR-012](../../docs/adr/012-generator-runtime.md)).

- **Storage.** `ProjectExport` keeps the last export of each project: its document and the Prisma schema the generator wrote for it. `ExportMigration` keeps every migration shipped. It is append-only: a shipped migration is never changed or removed, because `migrate deploy` skips a migration it has already applied.
- **Computing.** `ExportsService.record` generates the schema of the saved project, then runs `prisma migrate diff` from the last exported schema, or from an empty database the first time. This needs no database. With no schema change, it adds no migration. When the generator refuses the project, it answers 422 with the issues and records nothing.
- **One transaction per migration.** Prisma's own `BEGIN` and `COMMIT` are removed first, since a nested `COMMIT` would end the transaction early. New values of an existing enum go first, in their own migration: PostgreSQL refuses to use a value in the transaction that adds it (`unsafe use of new value`).
- **Names** are `YYYYMMDDHHMMSS_init`, `_add_enum_values` or `_update`, in UTC, each one at least a second after the last one, so `migrate deploy` applies them in order.
- **Two exports of the same project** run one after the other: the second waits for a lock on the project, then diffs from the first one.
- **Renames keep the data.** Prisma only sees names, so it would drop a renamed model, field or enum and add it again. The API matches items by id instead: `migrate diff` first drops the items the project no longer has, then `renameSql` renames every table, column, enum type, key and index Prisma derived from a renamed item, listed by `databaseObjects` from `@brume/generator`. When a rename changes which model sorts first in a many-to-many relation, the `A` and `B` columns of its join table swap, and their primary key and index are built again.
- **Values for the existing rows.** A new required field without a default, a field that becomes required, or a required field whose type change creates the column again, needs a value for the rows already there: `record(projectId, values)` takes it by field id and checks it like a default value. The field is first added as optional, the rows where it is `NULL` get the value, then it becomes required. A missing or invalid value answers 422 with one issue on the field, and records nothing.
- **Refused changes.** A new unique field on a model with rows must be optional, without a default: one value would fill every row and break the constraint. The export answers 422 instead.

`history.test.ts` exports several versions of the sample projects, with renames, a join table whose columns swap and required fields that need values. It applies the whole history to an empty database and checks with `migrate diff --exit-code` that the database matches the last schema, then checks that the rows inserted halfway kept their data.

Measured on Prisma 7.10.1:

| Fact                                                                                                                                          | What the API does                                                                             |
| --------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `migrate diff` prints the SQL only when `prisma.config.ts` has a `datasource`, even without a URL. Without one, it prints nothing and exits 0 | Its temporary config has `datasource: {}`, and an empty output is an error, not "no change"   |
| A removed enum value comes in Prisma's own `BEGIN` and `COMMIT`                                                                               | They are removed before the migration is wrapped in one transaction                           |
| A new enum value used as a default in the transaction that adds it fails: `unsafe use of new value`                                           | New enum values go first, in their own migration                                              |
| `ALTER INDEX` on the index of a primary or unique key renames the constraint too                                                              | Keys are renamed with `ALTER INDEX`, foreign keys with `RENAME CONSTRAINT`                    |
| Any type changed to `string` is changed in place, except `enum`. Every other type change drops the column and adds it again                   | The data of that column is lost: #194 lists the change. A required column needs a value again |

## Configuration

| Variable       | Default | Used for                                                     |
| -------------- | ------- | ------------------------------------------------------------ |
| `DATABASE_URL` |         | PostgreSQL connection string, read by the Prisma CLI and API |
| `PORT`         | `3000`  | Port the API listens on, read from the environment           |

The Prisma CLI and `pnpm dev` read the root `.env` file when it exists. A variable already set in the environment, for example in CI, takes precedence.

The `POSTGRES_*` values only apply when the database volume is first created. To change them later, run `docker compose down -v`, which deletes the local data, then start the database and apply the migrations again.
