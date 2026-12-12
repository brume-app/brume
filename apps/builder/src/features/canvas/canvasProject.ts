import type { Field, Project } from '@brume/shared';
import type { ModelNode } from '../model-block/ModelBlock';
import type { RelationEdgeModel } from './RelationEdge';

function toProjectField(field: Field): Field {
  return field;
}

/** Builds the project document consumed by generator validation from canvas state. */
export function createCanvasProject(
  nodes: readonly ModelNode[],
  edges: readonly RelationEdgeModel[],
): Project {
  const relations = edges.map((edge) => ({
    id: edge.id,
    from: edge.source,
    to: edge.target,
    kind: edge.data?.kind ?? 'one-to-many',
  }));

  return {
    version: 1,
    name: 'Canvas',
    models: nodes.map(({ id, data }) => ({
      id,
      name: data.model.name,
      fields: data.model.fields.map(toProjectField),
    })),
    relations,
    layout: Object.fromEntries(nodes.map((node) => [node.id, node.position])),
  };
}
