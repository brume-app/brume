# ADR-010: Express for the generated backends

- **Status:** Accepted
- **Date:** 2026-12-01
- **Deciders:** @Enzo-MAILLEFER

## Context and problem

Brume generates a backend from the project document (ADR-007). The generator already outputs a Prisma schema (ADR-009), but it needs a framework before it can output route handlers. ADR-008 picked NestJS for `apps/api` only and left this choice open. The generated code belongs to the user: they read it, change it and run it, so it must be easy to read and small. Each route is a chain of blocks (`route`, `auth`, `database`, `response`), and each block must map to something clear in the framework. The initial action plan suggested Node.js with Express and TypeScript.

## Options considered

1. **Express**: the most widely known Node.js framework, minimal, with no built-in validation or structure.
2. **Fastify**: faster, with built-in JSON Schema validation, but Fastify 5 requires full JSON schemas, and plugins, hooks and encapsulation add concepts to the generated code.
3. **NestJS**: the same framework as `apps/api`, but each model needs a module, a controller, a service and DTOs, plus decorators and their TypeScript flags.
4. **Hono**: lightweight and typed, built on Web Standards for many runtimes, but less known than Express to the people who will read the code.

## Decision

Use Express 5 with TypeScript in the generated backends, with Zod to validate requests. This follows the action plan. It does not decide how users sign in (tokens, sessions, providers), which belongs to the authentication work.

**Routes.** Each route of the project gives one Express route with its `method` and `path`. Its blocks run in chain order, and a block that rejects the request ends it. A route path must be valid in Express 5: parameters are JavaScript identifiers after `:`, a wildcard has a name, and the reserved characters `(`, `)`, `[`, `]`, `?`, `+` and `!` are not allowed. A `get`, `update` or `delete` operation needs a path parameter that identifies the record. A project that breaks one of these rules is rejected before generation, with an issue on the route path.

**Auth.** An `auth` block is one middleware placed before the handler. It responds `401` when the request has no signed-in user, and `403` when the user has none of the allowed roles. Every route uses the same middleware, which reads the user from the request. Until the authentication work decides how users sign in, this middleware is the one place the user completes.

**Validation.** The handler validates its input with Zod before it calls Prisma. The body of a `create` is checked against a schema derived from the fields of the model: required fields without a default are required, and unknown keys are rejected. An `update` uses the same schema with every field optional. Path parameters are checked and converted to the type of the record id. Input that fails the check gets a `400` response with the list of issues, and Prisma is never called.

**Database and response.** A `database` block calls Prisma on its model with its operation: `findMany` for `list`, `findUnique` for `get`, then `create`, `update` and `delete`. The `response` block sends its status code with the result as JSON. A `204` sends no body.

**Errors.** One error-handling middleware is registered after all routes. Express 5 forwards a rejected promise from an `async` handler to it, so handlers have no `try`/`catch`. It maps errors to responses:

- A validation error gives `400` with its issues.
- A `get` that finds no record, and the Prisma code `P2025` (record not found on `update` or `delete`), give `404`.
- The Prisma code `P2002` (unique constraint) gives `409`.
- Any other error gives `500` with a generic message. The original error is logged, never sent to the client.

Every error response has the same JSON shape, with a message and, for `400`, the issues.

## Reason

Express is the framework most developers already know, so the generated code is readable for the people who download it. Each block maps to one plain Express concept: a route, a middleware, a Prisma call, a `res.status().json()`. This keeps the amount of generated code small. Express 5 forwards rejected promises to the error handler, which removes the `try`/`catch` that every handler needed in Express 4. NestJS fits our own API (ADR-008), but in generated code its modules, services and decorators multiply the files for each model and hide the route behind the framework. Fastify needs JSON Schema or an extra type provider, which is more for the generator to output and for the user to read. All four work the same way with Prisma 7 (ADR-009), so Prisma does not decide between them. Zod is the schema library the team already uses in `packages/shared` (ADR-007), so the generator outputs validation the team knows.

## Consequences accepted

Express has no built-in validation or project layout: the generator outputs the Zod schemas, the error handler and the folder structure itself, and must keep them consistent. The team works with two frameworks, NestJS in `apps/api` and Express in the generated code, so writing our own API does not train us on the generated one. The route path rules of Express 5 must be checked before generation, or the generated app fails at startup or matches the wrong requests. The generated auth middleware cannot check real users until the authentication work picks a sign-in method. Prisma error codes are mapped by hand, so a new case (for example a foreign key error) needs a generator change. Express is slower than Fastify, which we accept for generated backends.
