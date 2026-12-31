# Architecture

This folder holds the architecture and data diagrams of Brume. Diagrams are updated in the same pull request as the change they describe. The data model is in [data.md](data.md).

## Repository layout

| Path                 | Role                               |
| -------------------- | ---------------------------------- |
| `apps/builder`       | Web canvas editor (React, Vite)    |
| `apps/api`           | Backend API (NestJS, PostgreSQL)   |
| `apps/website`       | Landing page (static HTML and CSS) |
| `packages/generator` | Code generator                     |
| `packages/shared`    | Shared types and exchange format   |

## Components

Solid arrows exist on `main`. Dashed arrows are planned: the table below gives their source. The generator already returns the files of the exported backend, but no app calls it yet.

```mermaid
flowchart LR
  user(["User in a browser"])
  canvas["apps/builder<br/>React, React Flow"]
  api["apps/api<br/>NestJS"]
  db[("PostgreSQL")]
  shared[["packages/shared<br/>projectSchema"]]
  generator[["packages/generator<br/>validate, generate"]]
  exported["Exported backend<br/>Express, Prisma, Docker, CI"]

  user --> canvas
  canvas -->|types only| shared
  api --> shared
  generator --> shared
  api -->|Prisma| db
  canvas -. "save and load" .-> api
  canvas -. "live issues" .-> generator
  api -. "export" .-> generator
  generator -->|files| exported
```

| Part             | State   | What it does                                                                                                                                                                        | Source                                                                                                                  |
| ---------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Project document | Exists  | One versioned document, checked by `projectSchema` (Zod). The API stores it and the generator reads it. The canvas does not use it yet: it keeps its own React Flow state until #48 | [ADR-007](../adr/007-project-document.md)                                                                               |
| API and database | Exists  | `GET /health`, `GET /projects`, `GET /projects/:id`, `POST /projects` and `PUT /projects/:id`. The API checks every document with `projectSchema` and stores it as JSONB            | [ADR-003](../adr/003-postgresql-jsonb.md), [ADR-008](../adr/008-nestjs-backend.md), [ADR-009](../adr/009-prisma-orm.md) |
| Generator        | Exists  | A pure library: `generate(project)` returns the files of a backend, or the issues of the project. Neither app calls it yet                                                          | [ADR-012](../adr/012-generator-runtime.md), [generator README](../../packages/generator/README.md)                      |
| Canvas store     | Planned | The canvas keeps the project in a Yjs document, the base of real-time collaboration                                                                                                 | [ADR-001](../adr/001-realtime-collaboration.md), [ADR-011](../adr/011-canvas-store.md), #48                             |
| Save and load    | Planned | The canvas saves and loads projects through `/projects`                                                                                                                             | #50                                                                                                                     |
| Live issues      | Planned | The builder runs `validate` and shows each issue on its block                                                                                                                       | [ADR-012](../adr/012-generator-runtime.md), #189, #44 (#155)                                                            |
| Export           | Planned | The API runs the generator again on the saved project, adds the migrations and builds the export. The browser is never trusted                                                      | [ADR-012](../adr/012-generator-runtime.md), [ADR-013](../adr/013-exported-database-migrations.md), #194                 |

## From the canvas to a running backend

```mermaid
sequenceDiagram
  actor User
  participant Builder as apps/builder
  participant API as apps/api
  participant Generator as packages/generator
  participant Exported as Exported backend

  User->>Builder: draws models and relations
  Builder->>API: PUT /projects/:id with the project document
  API->>API: checks it with projectSchema, stores it
  User->>Builder: exports the project
  Builder->>API: export request
  API->>Generator: generate(saved project)
  Generator-->>API: files, or issues
  API-->>User: the files of the backend
  User->>Exported: docker compose up --build
```

Today the user draws on the canvas and the API saves projects, but the builder does not call the API yet and there is no export endpoint. The generator runs only in its own tests: they check the files it returns, and an end-to-end test starts the export of a sample project with `docker compose` and checks that it has a table for every model and that `GET /health` answers.

## Exported backend

The generator writes a backend that belongs to the user ([ADR-010](../adr/010-generated-backend-framework.md)). The [generator README](../../packages/generator/README.md#generated-files) describes each file.

| Files                                                                             | Role                                                                                        |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `prisma/schema.prisma`, `prisma.config.ts`                                        | The database layer, from the models and relations of the project                            |
| `package.json`, `tsconfig.json`, `src/server.ts`                                  | An Express 5 server that answers `GET /health`                                              |
| `Dockerfile`, `docker-compose.yml`, `.env.example`, `.dockerignore`, `.gitignore` | `docker compose up --build` starts PostgreSQL, creates the tables, then starts the server   |
| `.github/workflows/ci.yml`                                                        | GitHub Actions: builds the code and, in parallel, starts the stack and checks `GET /health` |

```mermaid
flowchart LR
  subgraph compose["docker compose up --build"]
    postgres[("postgres<br/>PostgreSQL 18")]
    app["app<br/>prisma db push, then node dist/server.js"]
  end
  app -->|DATABASE_URL| postgres
  client(["Client"]) -->|"127.0.0.1:3000"| app
```

`prisma db push` is an intermediate step: versioned migrations, applied by a one-off `migrate` service, will replace it ([ADR-013](../adr/013-exported-database-migrations.md), #195).

## Environments

| Environment | Runs                                                                                                                                                                | Source                                        |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Local       | `docker compose up` at the root: `postgres`, `migrate` (applies the API migrations, then exits), `api` and `builder`, with hot reload                               | [README](../../README.md)                     |
| CI          | GitHub Actions on every pull request and every push to `main`: lint, format, types, tests with coverage, build, the end-to-end test of the export, lockfile sources | `.github/workflows/ci.yml`                    |
| Staging     | Planned: a self-hosted VPS with Docker Compose, deployed on every merge to `main`                                                                                   | [ADR-006](../adr/006-self-hosted-vps.md), #63 |

## Decisions

Structural decisions and their reasons are recorded in [`docs/adr`](../adr).

## Performance

The measured performance axis, indicators and initial targets are described in
[`docs/performance/axis.md`](../performance/axis.md).
