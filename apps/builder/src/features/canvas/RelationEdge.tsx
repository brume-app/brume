import {
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  useReactFlow,
  type Connection,
  type Edge,
  type EdgeProps,
} from '@xyflow/react';
import type { RelationKind } from '@brume/shared';
import type { ModelNode } from '../model-block/ModelBlock';

/** Data for a relation edge, including its cardinality and validation issues. */
export type RelationEdgeData = {
  kind: RelationKind;
};

/** A React Flow edge representing a model relation. */
export type RelationEdgeModel = Edge<RelationEdgeData, 'relation'>;

const DEFAULT_RELATION_KIND: RelationKind = 'one-to-many';

/** Creates a default relation edge from a valid React Flow connection. */
export function createRelationEdge(
  connection: Connection,
  existingEdges: RelationEdgeModel[] = [],
): RelationEdgeModel | null {
  const hasSameModels = existingEdges.some(
    (edge) =>
      (edge.source === connection.source &&
        edge.target === connection.target) ||
      (edge.source === connection.target && edge.target === connection.source),
  );

  if (connection.source === connection.target || hasSameModels) {
    return null;
  }

  return {
    ...connection,
    id: crypto.randomUUID(),
    type: 'relation',
    data: { kind: DEFAULT_RELATION_KIND },
  };
}

const relationOptions: Array<{ label: string; value: RelationKind }> = [
  { label: '1 - 1', value: 'one-to-one' },
  { label: '1 - N', value: 'one-to-many' },
  { label: 'N - N', value: 'many-to-many' },
];

/** Renders a relation with an editable cardinality selector. */
export function RelationEdge({
  id,
  sourceX,
  sourceY,
  sourcePosition,
  targetX,
  targetY,
  targetPosition,
  data,
  selected,
}: EdgeProps<RelationEdgeModel>) {
  const { setEdges } = useReactFlow<ModelNode, RelationEdgeModel>();
  const [edgePath, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
  });
  const { deleteElements } = useReactFlow();

  function handleKindChange(event: React.ChangeEvent<HTMLSelectElement>) {
    const kind = event.target.value as RelationKind;
    setEdges((currentEdges) =>
      currentEdges.map((edge) =>
        edge.id === id ? { ...edge, data: { ...edge.data, kind } } : edge,
      ),
    );
  }

  return (
    <>
      <BaseEdge id={id} path={edgePath} />
      <EdgeLabelRenderer>
        <div
          className="nodrag nopan"
          style={{
            position: 'absolute',
            transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
            pointerEvents: 'all',
          }}
        >
          {selected && (
            <button
              type="button"
              aria-label="Delete edge"
              title="Delete relation"
              onClick={() => deleteElements({ edges: [{ id }] })}
              style={{
                position: 'absolute',
                top: '-20px',
                left: '30px',
                zIndex: 1,
                width: '21px',
                height: '21px',
                padding: 0,
                border: '1px solid #cbd5e1',
                borderRadius: '50%',
                background: '#ffffff',
                color: '#64748b',
                cursor: 'pointer',
                fontSize: '18px',
                lineHeight: '20px',
                boxShadow: '0 2px 6px rgba(15, 23, 42, 0.12)',
              }}
            >
              ×
            </button>
          )}
          <select
            aria-label="Relation type"
            className="nodrag nopan"
            value={data?.kind ?? DEFAULT_RELATION_KIND}
            onChange={handleKindChange}
          >
            {relationOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      </EdgeLabelRenderer>
    </>
  );
}
