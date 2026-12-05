import { fieldSchema, type Field, type Project } from '@brume/shared';
import type { ModelNode, ModelNodeData } from '../model-block/ModelBlock';
import type { RelationEdgeModel } from './RelationEdge';

function toModelName(label: string) {
  const name = (label.match(/[A-Za-z0-9]+/g) ?? [])
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join('');
  const normalized = /^[A-Za-z]/.test(name) ? name : `Model${name}`;
  return normalized.slice(0, 63) || 'Model';
}

function toProjectField(field: ModelNodeData['fields'][number]): Field {
  const base = {
    id: field.id,
    name: field.name,
    required: field.required,
    unique: field.unique,
  };
  const defaultValue = field.defaultValue;
  let candidate: unknown;

  switch (field.type) {
    case 'string':
      candidate = {
        ...base,
        type: 'string',
        ...(defaultValue === '' ? {} : { defaultValue }),
      };
      break;
    case 'number': {
      const value = Number(defaultValue);
      candidate = {
        ...base,
        type: 'number',
        ...(defaultValue === '' || !Number.isFinite(value)
          ? {}
          : { defaultValue: value }),
      };
      break;
    }
    case 'boolean':
      candidate = {
        ...base,
        type: 'boolean',
        ...(defaultValue === 'true' || defaultValue === 'false'
          ? { defaultValue: defaultValue === 'true' }
          : {}),
      };
      break;
    case 'date':
      candidate = {
        ...base,
        type: 'date',
        ...(defaultValue === '' ? {} : { defaultValue }),
      };
      break;
    case 'json': {
      try {
        candidate = {
          ...base,
          type: 'json',
          ...(defaultValue === ''
            ? {}
            : { defaultValue: JSON.parse(defaultValue) as unknown }),
        };
      } catch {
        candidate = { ...base, type: 'json' };
      }
      break;
    }
    case 'enum':
      candidate = {
        ...base,
        type: 'enum',
        enumValues: [defaultValue || 'VALUE'],
        ...(defaultValue === '' ? {} : { defaultValue }),
      };
      break;
  }

  const parsed = fieldSchema.safeParse(candidate);
  if (parsed.success) return parsed.data;

  const fallback =
    field.type === 'enum'
      ? { ...base, type: 'enum' as const, enumValues: ['VALUE'] }
      : { ...base, type: field.type };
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
      name: toModelName(data.label),
      fields: data.fields.map(toProjectField),
    })),
    relations,
    layout: Object.fromEntries(nodes.map((node) => [node.id, node.position])),
  };
}
