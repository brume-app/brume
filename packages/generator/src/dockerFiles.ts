import type { GeneratedFile } from './types';

/**
 * Node.js version of the generated backend: the image of its `Dockerfile` and
 * the version its CI runs with. It must match the root `Dockerfile`.
 */
export const NODE_VERSION = '26.13.1';

const DOCKERFILE = `# Build stage: install every dependency, generate the Prisma client, compile TypeScript, then drop the dev dependencies
FROM node:${NODE_VERSION}-alpine AS build
WORKDIR /app
COPY package.json ./
RUN npm install
COPY tsconfig.json prisma.config.ts ./
COPY prisma ./prisma
COPY src ./src
RUN npx prisma generate && npm run build && npm prune --omit=dev

# Runtime stage: the same production dependencies the code was built with, the Prisma schema and the compiled code
FROM node:${NODE_VERSION}-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY package.json prisma.config.ts ./
COPY prisma ./prisma
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
USER node
EXPOSE 3000
# Create or update the tables from the Prisma schema, then start the server.
# If a schema change would lose data (a removed field, a new required field on a table with rows),
# db push stops and the server does not start: reset the database with docker compose down -v.
# exec hands the process over to node, so it gets the SIGTERM of docker compose stop.
CMD ["sh", "-c", "node_modules/.bin/prisma db push && exec node dist/server.js"]
`;

const DOCKER_COMPOSE = `# Start with: docker compose up --build
# Values come from .env when it exists, otherwise from the defaults below.
services:
  postgres:
    image: postgres:18-alpine
    environment:
      POSTGRES_USER: \${POSTGRES_USER:-app}
      POSTGRES_PASSWORD: \${POSTGRES_PASSWORD:-app}
      POSTGRES_DB: \${POSTGRES_DB:-app}
    ports:
      - '127.0.0.1:\${POSTGRES_PORT:-5432}:5432'
    volumes:
      - postgres-data:/var/lib/postgresql
    healthcheck:
      test: ['CMD-SHELL', 'pg_isready -h 127.0.0.1 -U "$$POSTGRES_USER" -d "$$POSTGRES_DB"']
      interval: 5s
      timeout: 5s
      retries: 10

  app:
    build: .
    # Forwards SIGTERM even while prisma db push runs, before the server starts
    init: true
    environment:
      DATABASE_URL: postgresql://\${POSTGRES_USER:-app}:\${POSTGRES_PASSWORD:-app}@postgres:5432/\${POSTGRES_DB:-app}
      PORT: 3000
    ports:
      - '127.0.0.1:\${PORT:-3000}:3000'
    depends_on:
      postgres:
        condition: service_healthy
    healthcheck:
      test: ['CMD', 'wget', '-q', '--spider', 'http://127.0.0.1:3000/health']
      interval: 5s
      timeout: 5s
      retries: 10
      # prisma db push runs before the server listens
      start_period: 30s

volumes:
  postgres-data:
`;

const ENV_EXAMPLE = `# Copy this file to .env and adjust the values if needed.
# docker-compose.yml uses the same values as defaults when .env is missing.

# PostgreSQL started by docker-compose.yml
POSTGRES_USER=app
# Use only URL-safe characters in the password (no #, /, ?, @ or :): docker-compose.yml puts it into a connection URL as is.
POSTGRES_PASSWORD=app
POSTGRES_DB=app
POSTGRES_PORT=5432

# Port of the server on this machine
PORT=3000

# Connection string to run the server outside Docker. Must match the POSTGRES_* values above.
DATABASE_URL=postgresql://app:app@localhost:5432/app
`;

const DOCKERIGNORE = `node_modules
dist
src/generated
.env
`;

const GITIGNORE = `node_modules
dist
src/generated
.env
`;

/**
 * Generates the files that run the backend with Docker.
 *
 * @remarks
 * `docker compose up --build` starts PostgreSQL, then the server once the
 * database is ready. The image generates the Prisma client when it is built,
 * and the container creates the tables with `prisma db push` before the
 * server starts, since the project has no migrations. Ports are bound to
 * `127.0.0.1` only. The values in
 * `.env.example` are the defaults of `docker-compose.yml`, so the project
 * starts without a `.env` file.
 *
 * @returns `Dockerfile`, `docker-compose.yml`, `.env.example`,
 * `.dockerignore` and `.gitignore`, which keep `.env` and the Prisma client
 * generated on the host out of the image and the repository.
 */
export function dockerFiles(): GeneratedFile[] {
  return [
    { path: 'Dockerfile', content: DOCKERFILE },
    { path: 'docker-compose.yml', content: DOCKER_COMPOSE },
    { path: '.env.example', content: ENV_EXAMPLE },
    { path: '.dockerignore', content: DOCKERIGNORE },
    { path: '.gitignore', content: GITIGNORE },
  ];
}
