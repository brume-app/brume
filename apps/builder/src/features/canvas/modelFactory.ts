import type { Model } from '@brume/shared';
import type { XYPosition } from '@xyflow/react';
import { createField, type ModelNode } from '../model-block/ModelBlock';

/** Wraps an exchange-format model as a React Flow node. */
export function createModelNode(model: Model, position: XYPosition): ModelNode {
  return {
    id: model.id,
    type: 'model',
    position,
    data: model,
  };
}

/** Creates a new model with a valid exchange-format document shape. */
export function createNewModelNode(
  index: number,
  position: XYPosition,
): ModelNode {
  const model: Model = {
    id: crypto.randomUUID(),
    name: `Model${index}`,
    fields: [createField({ name: 'name' })],
  };

  return createModelNode(model, position);
}
