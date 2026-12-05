# ADR-013: Versioned migrations for exported projects, applied by a one-off service

- **Status:** Accepted
- **Date:** 2026-12-04
- **Deciders:** @Enzo-MAILLEFER, @VictorJacquinotFega

## Context and problem

An exported project runs with docker-compose and keeps its data in a PostgreSQL volume. The generator outputs a Prisma schema (ADR-009) but no migrations, so today the app container runs `prisma db push` before the server starts. When the user changes the project and exports it again, the tables already hold rows. `db push` then stops on any change that loses data or cannot fill existing rows, and the server never starts. The only way out is to delete the volume. It also forces the Prisma CLI into the runtime image. ADR-009 already uses versioned migrations for `apps/api`, but not for the generated projects.

## Options considered

1. **Keep `prisma db push` and document the reset**: no migration files, but a removed field, a renamed field or a new required field on a table with rows blocks the start until the user deletes all the data.
2. **Versioned migrations and `prisma migrate deploy`**: each export ships the SQL history of the schema, but `migrate deploy` applies a destructive migration without any warning, so the warning must come from Brume.
3. **A one-off compose service for the schema step**: the runtime image no longer needs the CLI, but this only moves the command, and with `db push` it keeps all the limits of option 1.

## Decision

Options 2 and 3 together: the export ships versioned migrations, and a one-off `migrate` service applies them with `prisma migrate deploy` before the server starts. This drops `prisma db push` from exported projects.

**Where migrations are computed.** `apps/api` computes them during the export, around the generator, which stays a pure library (ADR-012). For each project, the API stores the Prisma schema of the last export and every migration it has shipped. When the new schema differs, it runs `prisma migrate diff` from the last schema to the new one. This compares two files and needs no database. The first export diffs from an empty schema. An export with no schema change adds no migration. The CLI in `apps/api` uses the same Prisma version as the generated projects.

**History rules.** The history is append-only. A shipped migration is never changed or removed, because `migrate deploy` silently skips a migration it has already applied, even if its file changed. Migration names sort in creation order. Every export ships the whole history, so a database at any earlier export, or an empty one, reaches the new schema, unless a migration listed as a warning fails on its rows. That database then needs the manual step described in the consequences.

**Each migration is atomic.** Prisma does not wrap a migration in a transaction, so a failure can leave half of it applied. The API makes each migration one transaction, in `BEGIN` and `COMMIT`. Prisma already writes its own `BEGIN` and `COMMIT` around some changes, such as a removed enum value, and a nested `COMMIT` would end the transaction early, so the API removes them first. PostgreSQL refuses some statements inside a transaction: a new enum value cannot be used in the transaction that adds it. Such a change is split into two migrations, the new value first.

**Changes to tables with rows.** The API compares the last exported project and the new one by item id. This is something `migrate diff` cannot do, because it only sees names.

- A renamed model, field or enum keeps its data: the migration renames the table, column or type, instead of dropping and adding it. Prisma names indexes, constraints and enum types after the model and the field, so they are renamed too.
- A new required field without a default, or an optional field that becomes required, needs a value for the existing rows. The user gives it at export time. For a new field, the migration adds the column as optional. Then it fills the rows where the column is NULL and makes the column required. A unique field is the exception, because one value cannot fill it on several rows. On a model from the last export, the API refuses a new unique field that is required or has a default. An optional field that becomes required and is unique after the export, even if it was not before, asks for no value: the migration only makes the column required, and it is listed as a warning, because it fails if a row is still NULL.
- A change that loses data (a deleted model or field, a removed enum value, a type change) is listed before the export, and the user must confirm it.
- A change that can still fail on existing data, such as a new unique constraint on a column with duplicates, is listed as a warning. If it fails, the transaction leaves the database unchanged, and the server does not start.

The builder shows this list and asks for the values. A refused change blocks the export. Under ADR-012, the API computes the list on the saved project and has the final say.

**Where the Prisma CLI runs.** Only in the `migrate` service. It is built from a stage of the generated `Dockerfile` that holds the CLI, the schema and the migrations. Its command is `prisma migrate deploy`, and then it exits. The `app` service waits for it to complete successfully. If a migration fails, `docker compose up` fails and names the `migrate` service. `prisma` becomes a dev dependency. The runtime stage installs its dependencies in a separate stage without the dev dependencies: `npm prune --omit=dev` keeps the CLI, because `@prisma/client` lists `prisma` as an optional peer dependency.

**Safety net.** A test applies the whole history of reference projects to an empty PostgreSQL. It then checks that the result has no difference from the last schema, so the API's rewrites never drift from what Prisma expects.

This ADR does not decide how the API stores the history (table or column), how the builder shows the list of changes, nor how to give a unique field a value for each existing row.

## Reason

Only versioned migrations keep the user's data across exports. Measured on Prisma 7 and PostgreSQL 18 with a generated project that had rows: `db push` blocked the start on a removed field, a new required field and a rename. Even `--accept-data-loss` could not apply the rename, because it adds a required column to a table with rows. With migrations, the same changes applied, and a rename kept its values. `prisma migrate diff` produced every migration offline, with no network.

The same tests show why Brume must add rules around Prisma. `migrate deploy` dropped a column full of data without a warning. A rename came out as a drop and an add. A failed migration of two statements left the first one applied, and a migration wrapped in `BEGIN` and `COMMIT` left nothing. After a failure, `migrate deploy` refused to run again (`P3009`) until the migration was marked as rolled back. Brume knows the id of every item, so it can see renames and required fields before the export, where Prisma only sees the result.

This is the workflow ADR-009 chose for `apps/api`, so the team uses one Prisma workflow. Three replicas running `migrate deploy` at the same time applied each migration once. Computing the diff in `apps/api` keeps Node out of the generator (ADR-012).

The one-off service removes the CLI, Prisma Studio and their dependencies from the runtime image. The image of the reference project went from 728 MB to 365 MB, and its `node_modules` from 354 MB to 76 MB. A failed migration stops `docker compose up` with a clear error that names the step, instead of an app container that exits before its server starts. On its own, option 3 would still use `db push`, so it does not solve the data problem.

## Consequences accepted

`apps/api` needs the Prisma CLI at runtime and runs it as a child process on temporary files for each export. The API must store the schema and the migrations of every exported project, forever, and the comparison by id is our own code, which must cover every kind of change. The API cannot see the rows, so it refuses a new unique field that is required or has a default even on an empty table. A user who changes the database schema or the migrations of their exported project by hand diverges from Brume's history, and the next export may not apply. A migration that fails, for example a unique constraint on duplicate values, still needs a manual step: fix the data, then `docker compose run --rm migrate npx prisma migrate resolve --rolled-back <name>`. The exported README must explain this. Changing the Prisma version can change the SQL of new migrations. Old migrations stay as shipped. Prisma 8 replaces `migrate deploy` with `db migrate` and has its own upgrade path, so moving to it needs a new ADR. No user database was created by `db push`, because no export route exists yet: a test database from that step is reset, not baselined.
