# ADR-012: The generator as a pure library, run in the builder and in the API

- **Status:** Accepted
- **Date:** 2026-12-04
- **Deciders:** @Enzo-MAILLEFER, @VictorJacquinotFega

## Context and problem

No ADR says where `packages/generator` runs. ADR-007, ADR-009 and ADR-010 describe what it outputs, not where. The export starts from the project saved in PostgreSQL (ADR-003), and its next steps need Node: checking the generated Prisma schema, building the archive and the CI/CD of exported projects. The builder also needs the generator while the user edits, to show the issues of the project on its blocks and to preview the generated API. Edits never stop once several people edit together (ADR-001), so this feedback cannot wait for a request on every change.

## Options considered

1. **Only in `apps/api`**: one place and one version, and the generator may use Node, but every edit needs a request to get feedback, and the server pays for every edit.
2. **Only in the builder**: instant feedback, but the export would trust a result computed in the browser, and the steps that need Node could not run.
3. **In both, with `apps/api` having the final say**: the builder runs the generator for live feedback, and the API runs it again on the saved project for the export. The generator must then run in a browser.

## Decision

Option 3.

**The generator is a pure library.** It takes a project and returns files or issues. Its source code uses no Node API: no Node built-in module and no Node global such as `process` or `Buffer`. Text inside templates is output, not code, so a template may contain `process.env`. Its tests may use Node. Two guards will enforce this, added after this ADR: the source is type-checked without the Node types and the tests with them, and a lint rule rejects Node built-in modules and globals in the source, outside the test files. Until then, nothing checks it.

**The builder runs it for live feedback.** It imports `validate` to show the issues on the blocks. `validate` expects a project that already matches `projectSchema`, and the document can be invalid while the user types (ADR-011). So the builder checks the snapshot with `projectSchema` first, and runs `validate` only when it passes. Both kinds of issues point to an item by its path, so both can be shown on the block they concern. The builder loads `generate` only on demand, in a separate chunk, when the user opens the preview of the generated API.

**`apps/api` has the final say.** The export always runs the generator on the project saved in the database, never on files or results sent by the browser. It checks the project again with `projectSchema` and `validate`. If the API finds issues, the export fails and the user sees the API's issues, even if the builder showed none.

**Node work stays in `apps/api`, around the generator.** Checking the generated Prisma schema, building the archive and the CI/CD of exported projects are steps of the API that run before or after the generator, not inside it. If generation later needs private or paid templates, secrets or heavy work, that part also runs only in `apps/api`, and the builder receives only public data.

This ADR does not decide the format of the export (archive, Git repository) nor how the generated code is produced (strings, templates or a syntax tree).

## Reason

The builder and the export run the same code on the same project, so the feedback on the canvas matches what the export accepts. This follows the rule of ADR-011: the builder checks a project before saving, and the API checks it again because the browser is never trusted.

The cost in the browser is small. Measured on Node 26 with the current generator, `validate` takes 0.33 ms and `generate` 1.3 ms for 50 models with 20 fields and 80 relations. At the limits of `projectSchema` (200 models of 200 fields, 500 relations, a 3.2 MB document), they take 6.5 ms and 43 ms. The generator adds about 8 KB gzip to the builder on top of Zod, which the builder needs anyway to check a project before saving (ADR-011). `validate` alone adds about 5 KB. The source already bundles for the browser with no error.

Option 1 would put a network round trip behind every edit: about 140 ms to a server on another continent, more than 10 times the time of `validate` at the limits of the schema. It would also make the server pay for every edit of every user, up to 43 ms and 3.2 MB per call, and the canvas would lose its feedback whenever the API is down. Its one gain, Node inside the generator, is not needed: every step that needs Node can run in `apps/api` around it. Option 2 cannot be trusted for the export and cannot run those Node steps.

Option 3 also keeps option 1 open: any part of the generation can move into `apps/api` later without removing the browser part.

## Consequences accepted

The generator can never read files or call Node from its source: templates stay inside the code, as strings or imported text. The type guard only holds while no dependency of the generator pulls the Node types into its source, so the lint rule is the guard that always applies. The generator needs a build for Node, like `packages/shared`, before `apps/api` can import it. A builder tab opened before a deployment runs the previous generator until it reloads, so its feedback can differ from the export for a while; the export, run by the API, is the one that counts. Live feedback must not slow down typing on large projects, which may need a delay between an edit and the check, or a Web Worker. The builder bundle grows with the generator, which is why `generate` is loaded only on demand.
