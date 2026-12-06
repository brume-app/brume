import type { XYPosition } from '@xyflow/react';
import { createField, type ModelNode } from '../model-block/ModelBlock';

/** Creates an editable model node at a canvas position. */
export function createModelNode(
  position: XYPosition,
  label = 'New model',
): ModelNode {
  return {
    id: crypto.randomUUID(),
    type: 'model',
    position,
    data: {
      label,
      fields: [
        createField({ name: 'id', required: true, unique: true }),
        createField({ name: 'name' }),
      ],
    },
  };
}

/** Places model blocks in a stable alphabetical grid. */
export function arrangeModelNodes(nodes: ModelNode[]): ModelNode[] {
  const columns = 3;
  const rowGap = 48;
  let rowY = 80;
  let rowHeight = 0;

  return [...nodes]
    .sort((left, right) => left.data.label.localeCompare(right.data.label))
    .map((node, index) => {
      const column = index % columns;
      const measuredHeight = node.measured?.height;

      if (column === 0 && index > 0) {
        rowY += rowHeight + rowGap;
        rowHeight = 0;
      }

      if (typeof measuredHeight === 'number' && measuredHeight > 0) {
        rowHeight = Math.max(rowHeight, measuredHeight);
      } else {
        rowHeight = Math.max(rowHeight, 320);
      }

      return {
        ...node,
        position: { x: 80 + column * 360, y: rowY },
      };
    });
}

export function getNextModelPosition(nodes: readonly ModelNode[]): XYPosition {
  const columns = 4;
  const index = nodes.length;
  const column = index % columns;
  const row = Math.floor(index / columns);
  let rowY = 80;

  for (let rowIndex = 0; rowIndex < row; rowIndex += 1) {
    let rowHeight = 320;
    for (let columnIndex = 0; columnIndex < columns; columnIndex += 1) {
      const node = nodes[rowIndex * columns + columnIndex];
      const measuredHeight = node?.measured?.height;
      if (typeof measuredHeight === 'number' && measuredHeight > 0) {
        rowHeight = Math.max(rowHeight, measuredHeight);
      }
    }
    rowY += rowHeight + 48;
  }

  return { x: 80 + column * 320, y: rowY };
}
