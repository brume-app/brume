import { fieldSchema, type Field, type Project } from '@brume/shared';
import type { ModelNode } from '../model-block/ModelBlock';
import type { RelationEdgeModel } from './RelationEdge';

function toModelName(label: string) {
  const name = (label.match(/[A-Za-z0-9]+/g) ?? [])
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join('');
  const normalized = /^[A-Za-z]/.test(name) ? name : `Model${name}`;
  return normalized.slice(0, 63) || 'Model';
}

function toProjectField(field: Field): Field {
  const parsed = fieldSchema.safeParse(field);
  if (parsed.success) return parsed.data;

  const fallback =
    field.type === 'enum'
      ? {
          id: field.id,
          name: field.name,
          required: field.required,
          unique: field.unique,
          type: 'enum' as const,
          enumValues: ['VALUE'],
        }
      : {
          id: field.id,
          name: field.name,
          required: field.required,
          unique: field.unique,
          type: field.type,
        };
  const fallbackParsed = fieldSchema.safeParse(fallback);
  return fallbackParsed.success ? fallbackParsed.data : (fallback as Field);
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
      name: toModelName(data.name),
      fields: data.fields.map(toProjectField),
    })),
    relations,
    layout: Object.fromEntries(nodes.map((node) => [node.id, node.position])),
  };
}
