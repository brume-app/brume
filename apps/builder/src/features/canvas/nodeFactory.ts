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

/** Creates a model in the project document at a canvas position. */
export function createModelNode(
  _position: XYPosition,
  name = 'NewModel',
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
