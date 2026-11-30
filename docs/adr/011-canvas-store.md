# ADR-011: A Yjs document as the canvas store

- **Status:** Accepted
- **Date:** 2026-11-30
- **Deciders:** @Enzo-MAILLEFER

## Context and problem

ADR-007 makes the `Project` document the canvas state, and ADR-001 asks for a state compatible with Yjs. Neither picks the store that holds it. Today the nodes live in React Flow local state and the fields live in node `data`. The canvas needs one store for the document before it can add undo and redo, saving and, later, real-time collaboration.

## Options considered

1. **A Yjs `Y.Doc`**: the document lives in Yjs shared types, with `Y.UndoManager` for undo and redo; plain values in a shared type are last-writer-wins.
2. **A plain store (Zustand) migrated to Yjs later**: simple React state now, but undo needs another library and the whole store must be rewritten when collaboration lands.
3. **A hosted service (Liveblocks)**: storage, sync and undo are provided, but the data lives on the vendor's servers and needs an account and an API key.
4. **A Loro document**: another CRDT, with its own `UndoManager` and movable lists, but it is younger, and its docs show sync through a relay server you write yourself.

## Decision

Use a Yjs `Y.Doc` as the only store of the canvas document, with `Y.UndoManager` for undo and redo.

**Mapping.** The `Y.Doc` has four root types that follow `projectSchema`:

- `meta`, a `Y.Map` with `version` and `name`.
- `models`, a `Y.Array` of `Y.Map`, one per model, in the order of `Project.models`. Each model map holds `id`, `name` and `fields`, a `Y.Array` of `Y.Map`, one per field.
- `relations`, a `Y.Array` of `Y.Map`, one per relation, with `id`, `from`, `to` and `kind`.
- `layout`, a `Y.Map` from model id to a plain `{ x, y }` value.

Scalar values (`name`, `type`, `required`, `defaultValue`) are plain values in their map. `enumValues` and a `json` default are plain values replaced as a whole. An optional property that has no value is absent from the map, never set to `undefined`. A change that makes other properties invalid updates them in the same transaction: changing a field type removes or converts its `defaultValue`, and removes `enumValues` unless the new type is `enum`. Deleting a model also deletes its layout entry and every relation that uses it, in the same transaction.

**Deriving React Flow.** The canvas reads a `Project` snapshot rebuilt after each transaction, never node `data`. Each model gives one node, at its `layout` position; a model without a layout entry is shown at a default position. Each relation gives one edge, and a relation whose `from` or `to` model does not exist gives no edge. Selection, measured sizes and positions during a drag stay in React Flow local state: they are not part of the document and are not undone.

**Undo and redo.** One `Y.UndoManager` tracks all four root types, and only local changes. Local edits run with no transaction origin or with an origin listed in `trackedOrigins`. Loading a project and, later, updates from a network provider use another origin, so they are never undone. The undo history is empty after a project is loaded. One user action is one undo step:

- Each action (add, delete, connect, change a field type) is one transaction, and it is never merged with the edit before or after it.
- Typing in one input may merge into one step, within the `captureTimeout` of the `Y.UndoManager` (500 ms by default).
- A node drag writes nothing while React Flow reports `dragging: true`. When the drag ends, the final positions of every moved node are written in one transaction. Dragging several selected nodes is therefore one step too.

**Saving.** Saving builds the same `Project` snapshot the canvas reads: `version` and `name` come from `meta` at the root, and `models`, `relations` and `layout` from their shared types. It is checked with `projectSchema` from `packages/shared`. When building it, layout entries of a missing model and relations to a missing model are dropped. A document that fails the check is not sent: the user sees the error and the fields it points to, and the `Y.Doc` is not changed. A valid document is sent to the API, which validates it again. A failed request leaves the `Y.Doc` unchanged, the user sees the error, and can retry. Any transaction after the snapshot that was sent, undo included, marks the project as unsaved again. Opening a saved project validates it with `projectSchema` and fills a new `Y.Doc` in one transaction.

**Scope.** The saved format stays `Project` JSON (ADR-007), not the Yjs binary format, so the mapping above can change without migrating saved projects. This ADR does not choose a network provider, the server that relays updates, or live cursors and presence. They belong to the collaboration work.

## Reason

A `Y.Doc` is the state ADR-001 asks for, used from day one, so collaboration does not need a rewrite of the store. Yjs 13 already gives undo and redo: `Y.UndoManager` tracks only the origins it is told to, so it undoes local changes and leaves remote ones, which a snapshot-based undo cannot do. A plain store would need an undo library now and a second migration later. Loro has the same core features, but Yjs has the larger ecosystem: ready network providers and self-hosted servers such as Hocuspocus, which the collaboration work can reuse. A hosted service conflicts with self-hosting on our VPS (ADR-006) and makes the canvas data depend on a vendor. Keeping `Project` JSON as the saved format keeps the API, the JSONB column (ADR-003) and the generator unchanged.

## Consequences accepted

The canvas code writes through Yjs shared types instead of plain objects, and builds a `Project` snapshot from them, which is more code than a plain store. The document in the store can be invalid while the user types (for example a field name with a space); only saving checks it, so the save error must point to the field. Plain values are last-writer-wins: when collaboration lands, two users typing in the same name at the same time keep only one of the two values, unless names move to `Y.Text`. Adding collaboration still needs a provider, a relay server and a decision on how the server stores the document; until then, conflicts at the edges (a model moved while another user deletes it) are only handled by the rules above. `yjs` becomes a dependency of `apps/builder`.
