# Performance Axis

## Axis

Measure the time a Brume user waits for the next useful result as a project
changes size: canvas feedback, saved project, generated backend, then a backend
that answers requests. These waits affect whether editing feels responsive and
whether an export is ready to use. Measure each boundary separately so a slow
step can be attributed to its owning part.

Use project model count as the primary size axis. Results at 10, 50 and 100
models show how each wait grows; keep machine, browser, Node, PostgreSQL and
Docker conditions fixed when comparing results.

## Indicators

All targets below are initial p95 budgets at 100 models, not claims about
current performance.

### Canvas feedback

- **Formula:** p95 elapsed time from a committed model edit to the updated
  validation feedback being painted on the canvas.
- **Tool:** Playwright performance marks around the edit and the rendered
  validation state.
- **Conditions:** Load the 100-model project before timing; measure an edit that
  changes a model name and wait for the corresponding validation state.
- **Target:** At most 100 ms. This is the product's responsiveness budget for
  direct editing feedback, based on the commonly used 100 ms response threshold.
- **Code covered:** `apps/builder/src/features/canvas` and
  `apps/builder/src/features/model-block`.

### API save

- **Formula:** p95 time from sending a project save request until the API
  returns the saved project.
- **Tool:** A Node.js client using `performance.now()` around the API request.
- **Conditions:** Save the 100-model project to a warmed local API and
  PostgreSQL instance; exclude initial service and database startup.
- **Target:** At most 250 ms. This is an internal product budget for an
  interactive save, not a measured baseline.
- **Code covered:** `apps/api/src/projects`, including request handling,
  validation and persistence.

### Generator

- **Formula:** p95 time for `generate(project)` to return generated files for a
  valid project. `generate` includes generator validation.
- **Tool:** Node.js `performance.now()` around the generator call.
- **Conditions:** Call the generator in a warmed Node process; do not write the
  returned files to disk.
- **Target:** At most 50 ms. ADR-012 reports 43 ms for `generate` at the format's
  maximum size, which provides the initial upper bound.
- **Code covered:** `packages/generator/src/validate.ts`, `parse.ts` and
  `generateFiles.ts`.

### Generated backend readiness

- **Formula:** p95 time from starting the generated Docker Compose service until
  `GET /health` succeeds.
- **Tool:** Docker Compose startup plus a client polling `/health` with
  `performance.now()`.
- **Conditions:** Build the generated backend from the same project before
  timing; use a local PostgreSQL service and a clean container start for each
  run.
- **Target:** At most 5 s. This is an initial product budget for an export to
  become usable, to be reviewed against the first recorded baseline.
- **Code covered:** Generated `src/server.ts`, Docker files and startup
  configuration from `packages/generator`.

## Reading Results

Record the median and p95 for each indicator and each project size. Compare only
results from the same environment and scenario. A gain is a p95 improvement of
at least 10% without a median regression greater than 5%. Investigate an
indicator when it misses its target in three comparable runs or regresses by
more than 10% against its baseline.

Optimize the part covered by the failing indicator, then rerun the same
scenario. If a wait cannot be shortened, record the evidence and user impact;
making the wait visible is a valid outcome. Do not optimize from a single run or
compare results from different machines.
