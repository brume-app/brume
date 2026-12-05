import type { ModelNode } from '../model-block/ModelBlock';

/** Places model blocks in a stable alphabetical grid. */
export function arrangeModelNodes(nodes: ModelNode[]): ModelNode[] {
  return [...nodes]
    .sort((left, right) => left.data.name.localeCompare(right.data.name))
    .map((node, index) => ({
      ...node,
      position: {
        x: 80 + (index % 3) * 360,
        y: 80 + Math.floor(index / 3) * 320,
      },
    }));
}
