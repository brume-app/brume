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
  return [...nodes]
    .sort((left, right) => left.data.label.localeCompare(right.data.label))
    .map((node, index) => ({
      ...node,
      position: {
        x: 80 + (index % 3) * 360,
        y: 80 + Math.floor(index / 3) * 320,
      },
    }));
}
