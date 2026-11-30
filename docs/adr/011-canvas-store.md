# ADR-011: A Yjs document as the canvas store

- **Status:** Accepted
- **Date:** 2026-11-30
- **Deciders:** @Enzo-MAILLEFER

## Context and problem

ADR-007 makes the `Project` document the canvas state, and ADR-001 asks for a state that stays compatible with Yjs. Neither picks the store that holds the document. Today the nodes live in `useNodesState` inside `Canvas.tsx`, and the model fields live in the node `data`. Undo and redo, saving and later collaboration all depend on this store, so it must be chosen first.

## Options considered

1. **A Yjs `Y.Doc` now**: the document lives in Yjs shared types from the start, with undo from `Y.UndoManager`, but the `Project` must be mapped to these types.
2. **A plain store (Zustand), migrated to Yjs later**: simple and familiar, but undo has to be written or added with a plugin, and the store and its undo must be rewritten when collaboration starts.
3. **A hosted service (Liveblocks)**: storage, history, network and live cursors are provided, but it is a paid service, and self-hosting is only a paid add-on of its Enterprise plan.

## Decision

Use a Yjs `Y.Doc` as the canvas store, wrapped by one store module in `apps/builder`.

**Mapping.** The document has four top-level shared types:

- `meta`: a `Y.Map` with `version` and `name`.
- `models`: a `Y.Array` of `Y.Map`, one per model. Each model has `id`, `name` and `fields`, a `Y.Array` of `Y.Map`, one per field. `enumValues` is stored as a plain array.
- `relations`: a `Y.Array` of `Y.Map`, one per relation.
- `layout`: a `Y.Map` from a model id to its `{ x, y }` position.

Names are plain strings, not `Y.Text`. Lists added to the format later follow the same rule: a `Y.Array` of `Y.Map`.

**Writes.** Every user action (add, move or delete a block, connect two blocks, edit a field) is one `doc.transact` with a local origin. Components call the store, never `updateNodeData`.

**Derived nodes and edges.** The store listens to the document with `observeDeep`, builds a `Project` with `toJSON()`, and gives it to React with `useSyncExternalStore`. React Flow nodes are derived from `models` and `layout`, and edges from `relations`. Selection and measured sizes stay in React Flow.

**Undo and redo.** One `Y.UndoManager` covers the four shared types, with `trackedOrigins` set to the local origin only. Only local changes are undone: loading a project, and later the changes of other users, use other origins. During a drag, the position stays in React Flow. On `onNodeDragStop`, the store calls `stopCapturing()` and writes the position once, so a drag is one undo step. Changes made within the default `captureTimeout` (500 ms) are merged into one step.

**Saving and loading.** To save, the store turns the `Y.Doc` into `Project` JSON with `toJSON()`, checks it with `projectSchema` from `packages/shared`, then sends it to the API. An invalid document is not sent. To load, the API response is checked the same way, then written into a new `Y.Doc` with an origin the undo manager ignores, so the undo history starts empty.

**Out of scope.** The network provider (for example `y-websocket`), awareness, live cursors and offline storage. They get their own ADR when collaboration starts.

## Reason

A `Y.Doc` is the only option that meets ADR-001 without a later rewrite: collaboration only adds a provider on top of the same document. `Y.UndoManager` gives local-only undo and step grouping out of the box, so the store does not need its own history. Yjs 13 is MIT-licensed and has a single dependency. A plain store would be quicker to start, but its state and undo would be thrown away when collaboration lands. Liveblocks would put project data on a third-party service, against the self-hosted setup of ADR-006. The saved document stays the `Project` JSON of ADR-007, stored as JSONB (ADR-003), so the API and the generator do not see Yjs.

## Consequences accepted

The store module must map `Project` to Yjs types and back, and needs its own tests. Yjs shared types are less familiar than a plain store, so every write goes through the store's functions. `toJSON()` must give back exactly what `projectSchema` accepts, so an optional property that is not set is a missing key, not `undefined`. Node positions during a drag are not in the document, so other users will only see the final position. Each new list in the project format must be added to the mapping.
