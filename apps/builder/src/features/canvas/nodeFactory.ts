import type { XYPosition } from '@xyflow/react';
import type { Model } from '@brume/shared';
import { createField } from '../model-block/ModelBlock';

/** Creates a model in the project document at a canvas position. */
export function createModelNode(
  _position: XYPosition,
  name = 'New model',
): Model {
  return {
    id: crypto.randomUUID(),
    name,
    fields: [
      createField({ name: 'id', required: true, unique: true }),
      createField({ name: 'name' }),
    ],
  };
}
