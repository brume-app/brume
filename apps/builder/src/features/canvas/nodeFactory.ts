import type { XYPosition } from '@xyflow/react';
import type { Model, Project } from '@brume/shared';
import { createField } from '../model-block/ModelBlock';
import type { ModelNode } from '../model-block/ModelBlock';

/** Derives React Flow model nodes from the shared project document. */
export function deriveModelNodes(project: Project): ModelNode[] {
  return project.models.map((model) => ({
    id: model.id,
    type: 'model',
    position: project.layout[model.id] ?? { x: 80, y: 80 },
    data: { model },
  }));
}

/** Combines project-derived nodes with selection, measurement, and drag state. */
export function deriveCanvasNodes(
  projectNodes: readonly ModelNode[],
  localPositions: ReadonlyMap<string, XYPosition>,
  selectedNodeIds: ReadonlySet<string>,
  measurements: ReadonlyMap<string, NonNullable<ModelNode['measured']>>,
): ModelNode[] {
  return projectNodes.map((node) => {
    const measured = measurements.get(node.id);
    return {
      ...node,
      position: localPositions.get(node.id) ?? node.position,
      selected: selectedNodeIds.has(node.id),
      ...(measured ? { measured } : {}),
    };
  });
}

/** Drops drag state for models no longer present in the project snapshot. */
export function prunePointerDraggingNodeIds(
  pointerDraggingNodeIds: Set<string>,
  projectNodes: readonly ModelNode[],
): void {
  const modelIds = new Set(projectNodes.map((node) => node.id));
  for (const id of pointerDraggingNodeIds) {
    if (!modelIds.has(id)) pointerDraggingNodeIds.delete(id);
  }
}

/** Creates a model in the project document at a canvas position. */
export function createModelNode(
  _position: XYPosition,
  name = 'NewModel',
): Model {
  return {
    id: crypto.randomUUID(),
    name,
    fields: [createField({ name: 'name' })],
  };
}

const GRID_COLUMNS = 3;
const GRID_COLUMN_WIDTH = 360;
const GRID_START = 80;
const GRID_ROW_GAP = 48;
const FALLBACK_NODE_HEIGHT = 320;

function sortModelNodes(nodes: readonly ModelNode[]) {
  return [...nodes].sort((left, right) =>
    left.data.model.name.localeCompare(right.data.model.name),
  );
}

function gridRowTop(nodes: readonly ModelNode[], row: number) {
  let top = GRID_START;
  for (let previousRow = 0; previousRow < row; previousRow += 1) {
    const rowStart = previousRow * GRID_COLUMNS;
    const rowEnd = Math.min(rowStart + GRID_COLUMNS, nodes.length);
    let rowHeight = FALLBACK_NODE_HEIGHT;
    for (let index = rowStart; index < rowEnd; index += 1) {
      rowHeight = Math.max(
        rowHeight,
        nodes[index].measured?.height ?? FALLBACK_NODE_HEIGHT,
      );
    }
    top += rowHeight + GRID_ROW_GAP;
  }
  return top;
}

/** Places model blocks in a stable alphabetical grid sized to measured rows. */
export function arrangeModelNodes(nodes: ModelNode[]): ModelNode[] {
  const sortedNodes = sortModelNodes(nodes);
  return sortedNodes.map((node, index) => ({
    ...node,
    position: {
      x: GRID_START + (index % GRID_COLUMNS) * GRID_COLUMN_WIDTH,
      y: gridRowTop(sortedNodes, Math.floor(index / GRID_COLUMNS)),
    },
  }));
}

/** Returns the next non-overlapping model position after alphabetical layout. */
export function nextModelPosition(nodes: readonly ModelNode[]): XYPosition {
  const sortedNodes = sortModelNodes(nodes);
  const index = sortedNodes.length;
  return {
    x: GRID_START + (index % GRID_COLUMNS) * GRID_COLUMN_WIDTH,
    y: gridRowTop(sortedNodes, Math.floor(index / GRID_COLUMNS)),
  };
}
