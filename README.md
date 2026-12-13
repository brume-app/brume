# Brume

Brume is a visual backend builder. Design your data model on a canvas (models, fields, relations), then export a ready-to-run backend project.

> **Status:** early development. The builder includes a local canvas demo with generator validation; saving projects through the API is in progress.

## Prerequisites

- Node.js, at the version pinned in [`.nvmrc`](.nvmrc)
- pnpm, through Corepack (the version is pinned in `package.json`). Node.js 26 no longer ships Corepack, so install it first (see below)
- Docker and Docker Compose, to run PostgreSQL
- Git and a GitHub account

## Getting started

```sh
git clone https://github.com/brume-app/brume.git
cd brume
nvm use                       # Node.js version from .nvmrc
npm install --global corepack # Node.js 26 no longer ships Corepack
corepack enable               # pnpm at the pinned version
pnpm install                  # installs every workspace and sets up the Git hooks
cp .env.example .env
docker compose up             # PostgreSQL, API and builder, with hot reload
```

## Running locally

`docker compose up` starts the whole stack. Your code is mounted into the containers, so the API and the builder reload when you save.

| Command                        | What it does                                                               |
| ------------------------------ | -------------------------------------------------------------------------- |
| `docker compose up`            | Starts PostgreSQL, applies the migrations, then starts the API and builder |
| `docker compose up --build -V` | Same, after a dependency or Prisma schema change (rebuilds `node_modules`) |
| `docker compose down`          | Stops everything, keeping the database data                                |

The API listens on <http://127.0.0.1:3000> and the builder on <http://localhost:5173>. Use `127.0.0.1` rather than `localhost` for the API in HTTP clients such as Bruno: the port is only published on IPv4.

To run the API or the builder on your machine instead (for example to run the tests), start only the database. Run the API and the builder in separate terminals, since each `dev` command keeps running until you stop it:

```sh
docker compose up postgres -d --wait
pnpm --filter @brume/api db:deploy
pnpm --filter @brume/api dev
pnpm --filter @brume/builder dev
```

See the [API README](apps/api/README.md) for the database workflow.

### `pnpm install` fails with `Permission denied`

On Linux, this happens when the stack ran before `pnpm install`, for example on a first run with Docker only. Docker then creates each `node_modules` folder it mounts (`x-app` in `docker-compose.yml`) as an empty folder owned by `root`, and you cannot write into it. The folders are empty, so you can remove them yourself, then install again. Stop the stack first: while it runs, removing a folder detaches the container's own `node_modules`, and the container then loads the dependencies of your machine.

```sh
docker compose down
rmdir node_modules apps/api/node_modules apps/api/src/generated \
  apps/builder/node_modules packages/generator/node_modules \
  packages/shared/node_modules
pnpm install
```

`rmdir` only removes empty folders, so it never deletes installed dependencies. It prints an error for a folder that is missing or not empty: you can ignore it.

## Commands

| Command             | What it does                    |
| ------------------- | ------------------------------- |
| `pnpm lint`         | Runs ESLint, with zero warnings |
| `pnpm format`       | Formats the code with Prettier  |
| `pnpm format:check` | Checks the formatting           |
| `pnpm typecheck`    | Type-checks every package       |
| `pnpm -r build`     | Builds every package            |
| `pnpm test`         | Runs the tests                  |
| `pnpm test:e2e`     | Runs the end-to-end tests       |

## Project structure

| Folder                                   | Content                                            |
| ---------------------------------------- | -------------------------------------------------- |
| [`apps/builder`](apps/builder/README.md) | The canvas web application and local demo          |
| `apps/api`                               | The Brume backend API                              |
| `packages/generator`                     | The code generation engine                         |
| `packages/shared`                        | The exchange format shared by canvas and generator |
| `apps/website`                           | The landing page (static HTML and CSS)             |

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Questions and ideas are welcome in [GitHub Discussions](https://github.com/brume-app/brume/discussions). To report a security issue, see [SECURITY.md](SECURITY.md).

## License

Brume is licensed under the [GNU AGPL-3.0](LICENSE).

The code that Brume generates for your projects belongs to you. The AGPL applies to Brume itself, not to the applications you build with it.
