# @brume/generator

The Brume code generator. It turns a project document from `@brume/shared` ([ADR-007](../../docs/adr/007-project-document.md)) into the files of a backend. Today it writes the database layer, a Prisma schema and its config ([ADR-009](../../docs/adr/009-prisma-orm.md)), a minimal Express 5 server ([ADR-010](../../docs/adr/010-generated-backend-framework.md)), the files that run it with Docker and its CI workflow.

## Usage

```ts
import { generate } from '@brume/generator';

const result = await generate(project);
if (result.ok) {
  for (const file of result.files) {
    // file.path, for example 'prisma/schema.prisma', and file.content
  }
} else {
  for (const issue of result.issues) {
    // issue.path, for example ['models', 1, 'fields', 0, 'name'], and issue.message
  }
}
```

To check a project without generating its files, `validate` returns the same issues:

```ts
import { validate } from '@brume/generator/validate';

const issues = validate(project); // [] when the project can be generated

// Only when the user opens the preview:
const { generate } = await import('@brume/generator');
```

Import `validate` from `@brume/generator/validate` in the builder. Imported from `@brume/generator`, it would put `generate` and every output step in the same chunk, and Vite could no longer load them on demand.

The package exports `generate`, `validate` and these types from `@brume/generator`, and `validate` alone from `@brume/generator/validate`:

| Type              | Content                                                                                                            |
| ----------------- | ------------------------------------------------------------------------------------------------------------------ |
| `GenerateResult`  | `{ ok: true, files }` or `{ ok: false, issues }`. Check `ok` first                                                 |
| `GeneratedFile`   | `path` from the root of the generated project, with `/` separators, and the full `content`                         |
| `GenerationIssue` | `path` of the item to change in the project document (same shape as Zod issue paths), and a `message` for the user |

- **An invalid project is a result, not an exception.** Every issue is returned at once, so the canvas can show each one on its block.
- **The project must already match `projectSchema`.** The canvas and the API check the shape of each item; the generator checks what the schema cannot: how items fit together.
- **The output is deterministic.** The same project always gives the same files, byte for byte, sorted by path.
- **It runs in Node and in the browser** ([ADR-012](../../docs/adr/012-generator-runtime.md)). After each change, the canvas checks the project with `projectSchema`, then `validate`, to show the issues on the blocks (#44), and loads `generate` only for the preview of the generated API (#51). `apps/api` checks the saved project again when it exports, and has the final say. Only the tests use Node APIs.

## Pipeline

```
Project ──validate──▶ issues? ──yes──▶ { ok: false, issues }
                        │ no
                        ▼
                      parse ──▶ ProjectModel ──generateFiles──▶ { ok: true, files }
```

| File               | Role                                                                                              |
| ------------------ | ------------------------------------------------------------------------------------------------- |
| `index.ts`         | The package entry: `generate` runs `validate`, then `parse` and `generateFiles`                   |
| `types.ts`         | The exported types: `GenerateResult`, `GeneratedFile` and `GenerationIssue`                       |
| `validate.ts`      | Finds every problem across models, fields and relations that would break the generated backend    |
| `parse.ts`         | Builds the internal model, `ProjectModel`, from a valid project                                   |
| `naming.ts`        | The naming rules of everything the generator adds. `parse` and `validate` both use it             |
| `generateFiles.ts` | Calls each output step and sorts the files by path                                                |
| `prismaSchema.ts`  | Output step: `prisma/schema.prisma`                                                               |
| `prismaConfig.ts`  | Output step: `prisma.config.ts`                                                                   |
| `serverFiles.ts`   | Output step: `package.json`, `tsconfig.json` and `src/server.ts`                                  |
| `dockerFiles.ts`   | Output step: `Dockerfile`, `docker-compose.yml`, `.env.example`, `.dockerignore` and `.gitignore` |
| `ciFiles.ts`       | Output step: `.github/workflows/ci.yml`                                                           |

## The internal model

`parse` turns the project document into a `ProjectModel` that the output steps read directly, so none of them has to resolve ids or deduce relation fields again. It does not depend on Prisma.

| Type             | Holds                                                                                                                  |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `ProjectModel`   | `name`, `models`, `relations`. The `layout` of the canvas is dropped                                                   |
| `ParsedModel`    | `id`, `name`, `primaryKey`, the user's `fields` in project order, `foreignKeys`, `relationFields`                      |
| `ParsedField`    | A deep copy of the user's field. An `enum` field also gets `enumName`                                                  |
| `ForeignKey`     | `name`, `target` (the model whose id it stores), `unique` (one-to-one), `required`                                     |
| `RelationField`  | `name`, `target` (the model itself, not its id), `isList`, `required`, and its `foreignKey` on the side that stores it |
| `ParsedRelation` | `id`, `kind`, `from` and `to` (the models themselves), `fromField`, `toField`                                          |

`required` is always `false` until relations can be required (#119).

### Naming rules

| Name                       | Rule                                                    | Examples                                                                                  |
| -------------------------- | ------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Primary key                | Always `id`                                             | `id`                                                                                      |
| Relation field, one record | The model name in camel case, keeping acronyms readable | `User` → `user`, `URL` → `url`, `HTTPRequest` → `httpRequest`, `API_KEY` → `api_key`      |
| Relation field, a list     | The plural of that name, with `pluralize`               | `Category` → `categories`, `Person` → `people`, `Sheep` → `sheep`, `UserURL` → `userURLs` |
| Foreign key                | The relation field name, plus `Id`                      | `user` → `userId`                                                                         |
| Enum of an `enum` field    | `<Model><Field>`, both capitalized                      | `Product.status` → `ProductStatus`                                                        |

A model named with a plural acronym keeps an odd casing (`URLs` → `urLs`): the casing cannot tell the final `s` from a new word.

### Relations

For a relation from `User` to `Post`:

| Kind           | Added to `User` | Added to `Post`                            |
| -------------- | --------------- | ------------------------------------------ |
| `one-to-many`  | `posts` (list)  | `user` and the foreign key `userId`        |
| `one-to-one`   | `post`          | `user` and the unique foreign key `userId` |
| `many-to-many` | `posts` (list)  | `users` (list), no foreign key             |

## Validation

`validate` returns one issue per problem. Each issue points to the item the user can change: their own field rather than a generated name, the later item rather than the earlier one. The message names the other side.

It reports:

- the same `id` used twice, anywhere in the project;
- a relation to a model that does not exist;
- a relation from a model to itself, and a second relation between the same two models in either direction, both [not supported yet](#not-supported-yet), with the issue on the relation itself (`['relations', i]`);
- an enum with the same value twice;
- two model names that differ only by case (`User` and `user` both give `prisma.user`), and a generated enum named exactly like a model or another enum;
- a model or enum name that Prisma reserves: its scalar types, `Prisma`, `PrismaClient` and the JavaScript keywords (`RESERVED_TYPE_NAMES`);
- two fields of a model with the same name, counting the fields the generator adds;
- a generated enum name, or a name Prisma derives for a constraint, an index or a join table (`<Model>_pkey`, `<Model>_<field>_key`, `<Model>_<key>_fkey`, `<Model>_<key>_idx`, `_<A>To<B>_AB_pkey`…), longer than the 63 characters PostgreSQL allows, so that nothing is ever cut;
- two derived names that are the same where PostgreSQL needs them unique (`A_b_c_key` for the field `c` of `A_b` and the field `b_c` of `A`), table names included: a model named `User_pkey` takes the name of the primary key of `User`;
- a string or JSON default with a NUL character or a broken Unicode character, which PostgreSQL or Prisma cannot store.

The TSDoc of `validate` is the full list.

### Not supported yet

| Limit                                                     | Why                                                                    |
| --------------------------------------------------------- | ---------------------------------------------------------------------- |
| A relation from a model to itself                         | The format has no relation name, so the two sides cannot be told apart |
| Two relations between the same two models                 | Same reason                                                            |
| Required relations                                        | The format has no flag for it yet (#119): every relation is optional   |
| Whole numbers and money                                   | The format has a single `number` type, written as `Float` (#118)       |
| Extra columns on a many-to-many link (a quantity, a date) | The join table is implicit: Prisma creates it                          |
| Routes                                                    | The format does not hold routes yet (#112, then #115)                  |

## Generated files

### `prisma/schema.prisma`

- The `prisma-client` generator writes an ESM client to `src/generated/prisma`, with `.js` import extensions like `apps/api`, and the datasource is PostgreSQL ([ADR-003](../../docs/adr/003-postgresql-jsonb.md)). The database URL is in `prisma.config.ts`, as Prisma 7 requires.
- Each model starts with `id String @id @default(uuid(7)) @db.Uuid`, then the user's fields in project order, then the relation fields. A relation field that stores a key is followed by that key.
- Enums come after all the models.
- The layout is exactly what `prisma format` writes.

| Format type | Prisma type                                     | Default written as                                                                 |
| ----------- | ----------------------------------------------- | ---------------------------------------------------------------------------------- |
| `string`    | `String`                                        | `"text"`, escaped with `JSON.stringify`                                            |
| `number`    | `Float`                                         | Plain digits: `19.99`, `0.0000001` (Prisma rejects `1e-7`)                         |
| `boolean`   | `Boolean`                                       | `true` or `false`                                                                  |
| `date`      | `DateTime`                                      | `now()`, or the ISO date-time as a string                                          |
| `json`      | `Json`                                          | The JSON as a string: `"{\"theme\":\"dark\"}"`. `null` stays the JSON value `null` |
| `enum`      | The generated enum, for example `ProductStatus` | The value, for example `DRAFT`                                                     |

`required: false` adds `?`, and `unique: true` adds `@unique`, written before `@default`.

Relations, for a relation from `User` to `Post`:

| Kind           | On `User`      | On `Post`                                                                                                     |
| -------------- | -------------- | ------------------------------------------------------------------------------------------------------------- |
| `one-to-many`  | `posts Post[]` | `user User? @relation(fields: [userId], references: [id])`, `userId String? @db.Uuid` and `@@index([userId])` |
| `one-to-one`   | `post Post?`   | The same, with `userId String? @unique @db.Uuid` and no `@@index`                                             |
| `many-to-many` | `posts Post[]` | `users User[]`; Prisma creates the join table `_PostToUser`                                                   |

- **`@@index` on one-to-many keys:** PostgreSQL never indexes a foreign key on its own. A unique key is already an index.
- **No `onDelete` is written,** so Prisma's default for optional relations applies: deleting a user sets `userId` to null on their posts.
- **The side of a one-to-one without the key** always stays optional, as Prisma requires.

### `prisma.config.ts`

It points Prisma to the schema and the migrations, and reads `DATABASE_URL`. It loads `.env` when the file exists, like `apps/api`. Without this file, Prisma 7 cannot run migrations.

### Server, Docker and CI files

- `package.json`, `tsconfig.json` and `src/server.ts`: a minimal Express 5 server ([ADR-010](../../docs/adr/010-generated-backend-framework.md)) that answers `GET /health`, listens on `PORT` and stops cleanly on `SIGTERM`. The routes of the project come with #115. `package.json` depends on `prisma` and `@prisma/client` at the version of `apps/api`; `prisma` is not a dev dependency because the container runs it at startup.
- `Dockerfile`, `docker-compose.yml`, `.env.example`, `.dockerignore` and `.gitignore`: `docker compose up --build` starts PostgreSQL, then the server once the database is ready, with the ports bound to `127.0.0.1`. The values of `.env.example` are the defaults of `docker-compose.yml`, so the project starts without a `.env` file. The image runs `prisma generate` when it is built, and the container runs `prisma db push` before the server starts, so the tables of the schema exist. When a new export would lose data, `db push` stops and the server does not start: reset with `docker compose down -v` (#182 decides on migrations). `.gitignore` and `.dockerignore` keep `src/generated` out.
- `.github/workflows/ci.yml`: a GitHub Actions workflow that runs on every pull request and every push to `main`. The `Build` job runs `npm install`, `npx prisma generate` and `npm run build`, which also checks the types. In parallel, the `Docker` job runs `docker compose up --build --wait`, checks that `GET /health` answers, then stops the stack. It uses `npm install`, not `npm ci`, because the export has no lockfile. Its actions are pinned to the same commits as the CI of this repo: `templateVersions.test.ts` fails when they drift. Its Node version is `NODE_VERSION`, the one of the generated `Dockerfile`: `ciFiles.test.ts` fails when they differ. The export has no linter and no tests yet, so the workflow has no step for them. The workflow does not depend on the project, so `src/__snapshots__/ci.yml` is its only sample.

## Adding an output step

An output step turns the internal model into one or more files: for example the Prisma schema, the Docker files, or later the route handlers of #115.

1. **Write the step** in `src/<step>.ts`. Export a function that takes the `ProjectModel`, or the part it needs, and returns the files or their content. Keep it pure and deterministic, and do not import Node APIs: the canvas runs the generator in the browser.
2. **Call it in `generateFiles.ts`.** The files are sorted by path there.
3. **Name new things in `naming.ts`**, and make `validate` check them: clashes, names Prisma reserves, length. `validate` must reject exactly what the step cannot write.
4. **Test it:**
   - Unit tests in `src/<step>.test.ts`, on small projects built with `parse` (see `prismaSchema.test.ts`).
   - A file snapshot of both sample projects with `toMatchFileSnapshot` in `src/__snapshots__/`. Its diff is the before/after sample the pull request template asks for.
   - When a real tool can check the output, run it in the tests, the way `generateFiles.test.ts` runs `prisma validate`, `prisma format --check` and `prisma migrate diff`. Add a test that the check can fail, so it never passes silently.
   - Add the new paths to the expected lists of files: in the step's own path test (for example in `dockerFiles.test.ts`) and in `index.test.ts`, which compares the whole list of paths with `toEqual`. `generateFiles.test.ts` checks that every file stays sorted by path.
5. **Document it:** TSDoc on every export, and this README.

## Prisma facts measured on 7.10.1

Measured on throwaway schemas, so nobody has to find them again:

| Fact                                                                                                                                                                                                                                                                    | Consequence                                                                         |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `prisma validate` rejects 57 model and enum names (its scalar types, `PrismaClient` and the JavaScript keywords, `using` included), and `prisma generate` also refuses `Prisma`. `Date` and other global names generate and compile. Field names have no reserved words | `RESERVED_TYPE_NAMES` in `validate.ts`                                              |
| Two models `User` and `user` pass `prisma validate`, but both become `prisma.user`                                                                                                                                                                                      | `validate` compares model names ignoring case                                       |
| Enum and column names are written in full, and PostgreSQL cuts every name to 63 characters                                                                                                                                                                              | `validate` checks the length of enum names and of every name Prisma derives         |
| Prisma cuts constraint, index and join table names to 63 characters itself, so two long names can become identical. `prisma validate` catches it for primary keys, unique keys and foreign keys, not for join tables                                                    | `validate` keeps every derived name within 63 characters, and checks for duplicates |
| A model named like an index of another model (`User_pkey`, `User_email_key`) passes `prisma validate`, and the migration fails with `relation "User_pkey" already exists`: PostgreSQL keeps tables and indexes in one namespace                                         | `validate` counts table names among the derived names                               |
| `@default(1e-7)` and `@default(1e+21)` are rejected, while JavaScript writes small and large numbers that way                                                                                                                                                           | `prismaSchema` writes numbers in plain digits                                       |
| A NUL character passes `prisma validate`, but PostgreSQL rejects it in text and JSON                                                                                                                                                                                    | `validate` rejects it                                                               |
| A lone surrogate fails `prisma validate` (`P1012`)                                                                                                                                                                                                                      | `validate` rejects it                                                               |
| `prisma migrate diff` prints nothing and exits 0 without a `prisma.config.ts`                                                                                                                                                                                           | The tests run Prisma on the generated files, config included                        |

## Tests

```sh
pnpm exec vitest run packages/generator
```

No database is needed. The tests run the Prisma CLI of the same version as `apps/api` in temporary folders under `node_modules/.cache`, where the generated config can load `prisma/config`. The folders are deleted afterwards.

### End-to-end test

```sh
pnpm test:e2e
```

`src/export.e2e.test.ts` generates the export of `blogProject`, writes it to a temporary folder and starts it with `docker compose up --build --wait`. It then checks that every model of the Prisma schema has a table and that `GET /health` answers `{ "status": "ok" }`. It needs Docker running, and `pnpm test` skips it. The stack gets its own Compose project name and free host ports, so it does not clash with the Brume stack. Afterwards, the containers, the volume, the image and the folder are removed. If `docker compose down` fails, the folder is kept and the error prints the command that cleans up.

To keep the stack running, for a demo or to see why the test fails, run `BRUME_E2E_KEEP=1 pnpm test:e2e`. The test prints the folder, the URL of the server and the command that stops the stack.
