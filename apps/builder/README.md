# @brume/builder

The Brume canvas app, built with React, Vite and React Flow.

## Run the canvas demo

From the repository root, install dependencies and start the builder:

```sh
pnpm install
pnpm --filter @brume/builder dev
```

Open <http://localhost:5173>. The canvas starts empty. Use the **Model** palette button to add a model, or drag it onto the canvas to choose its position.

## Canvas interactions

- Move blocks by dragging their headers or blank areas.
- Edit a model's fields, including field name, type, default, required and unique settings.
- Add or remove fields with the controls in each model block.
- Connect two models using their handles. The relation selector supports one-to-one, one-to-many and many-to-many.
- Self-relations and duplicate relations between the same pair of models are rejected.
- Select a block or relation and press Delete or Backspace to remove it.

Canvas state is local to the page and is lost when the canvas unmounts or the page reloads. Project persistence and generator validation are separate work in progress.

## Tests

Run the canvas and model-block component tests from the repository root:

```sh
pnpm exec vitest run apps/builder/src/features/canvas apps/builder/src/features/model-block
```
