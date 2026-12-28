# @brume/builder

The Brume canvas app, built with React, Vite and React Flow.

## Run the canvas demo

From the repository root, install dependencies and start the builder:

```sh
pnpm install
pnpm --filter @brume/builder dev
```

Open <http://localhost:5173>. The canvas starts empty. Click **Model** to add a block at the center of the current view. Repeated clicks offset the next block. Drag **Model** onto the canvas to center a block on the drop point. This demo is ready when the page loads at that address, model blocks can be added and connected, and the existing canvas interactions work locally.

## Canvas interactions

- Move blocks by dragging their headers or blank areas.
- Rename models with the model name input. Search by model name and select a result to center the canvas on that block.
- Arrange model blocks alphabetically; the grid uses measured block heights to avoid overlap.
- Edit a model's fields, including field name, type, default, required and unique settings.
- Set string minimum/maximum lengths and a regular-expression pattern, or number minimum/maximum values.
- Toggle soft delete on a model. These settings are kept in the project document; generated backend behavior for them is not implemented yet.
- Add or remove fields with the controls in each model block.
- Connect two models using their handles. The arrow points to the target model. The relation selector supports one-to-one, one-to-many and many-to-many.
- Self-relations and duplicate relations between the same pair of models are rejected.
- Select a block or relation and press Delete or Backspace to remove it.

The canvas uses a shared in-memory project document. Generator validation checks the shared project format and cross-model rules, and shows issues on affected models and relations. The project is lost when the canvas unmounts or the page reloads; saving and loading through the API is not wired up yet.

## Tests

Run the canvas and model-block component tests from the repository root:

```sh
pnpm exec vitest run apps/builder/src/features/canvas apps/builder/src/features/model-block
```
