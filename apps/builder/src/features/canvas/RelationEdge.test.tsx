import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import {
  MarkerType,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  type Node,
} from '@xyflow/react';
import { describe, expect, it } from 'vitest';
import { createRelationEdge } from './RelationEdge';
import { RelationEdge, type RelationEdgeModel } from './RelationEdge';
import { ProjectStore } from './projectStore';
import { ProjectStoreContext } from './projectStoreContext';

const relationNodes: Node[] = [
  { id: 'model-1', type: 'default', position: { x: 0, y: 0 }, data: {} },
  { id: 'model-2', type: 'default', position: { x: 240, y: 0 }, data: {} },
];

function RelationHarness({
  validationIssues = [],
}: {
  validationIssues?: string[];
}) {
  const [edges, , onEdgesChange] = useEdgesState<RelationEdgeModel>([
    {
      id: 'relation-1',
      source: 'model-1',
      target: 'model-2',
      type: 'relation',
      markerEnd: { type: MarkerType.ArrowClosed },
      data: { kind: 'one-to-many', validationIssues },
    },
  ]);

  return (
    <ReactFlow
      nodes={relationNodes}
      edges={edges}
      onEdgesChange={onEdgesChange}
      edgeTypes={{ relation: RelationEdge }}
    />
  );
}

describe('createRelationEdge', () => {
  it('creates a one-to-many relation from a connection', () => {
    const edge = createRelationEdge({
      source: 'model-1',
      sourceHandle: 'source',
      target: 'model-2',
      targetHandle: 'target',
    });

    expect(edge).toMatchObject({
      source: 'model-1',
      sourceHandle: 'source',
      target: 'model-2',
      targetHandle: 'target',
      type: 'relation',
      data: { kind: 'one-to-many' },
    });
    expect(edge?.id).toBeTruthy();
  });

  it('rejects self-relations', () => {
    expect(
      createRelationEdge({
        source: 'model-1',
        sourceHandle: 'source',
        target: 'model-1',
        targetHandle: 'target',
      }),
    ).toBeNull();
  });

  it('rejects a second relation in either direction', () => {
    const existingEdge = createRelationEdge({
      source: 'model-1',
      sourceHandle: 'source',
      target: 'model-2',
      targetHandle: 'target',
    });

    expect(existingEdge).not.toBeNull();
    expect(
      createRelationEdge(
        {
          source: 'model-2',
          sourceHandle: 'source',
          target: 'model-1',
          targetHandle: 'target',
        },
        existingEdge === null ? [] : [existingEdge],
      ),
    ).toBeNull();
  });

  it('updates the cardinality through the relation selector', async () => {
    const user = userEvent.setup();
    const store = new ProjectStore({
      version: 1,
      name: 'Test',
      models: [
        { id: 'model-1', name: 'One', fields: [] },
        { id: 'model-2', name: 'Two', fields: [] },
      ],
      relations: [
        {
          id: 'relation-1',
          from: 'model-1',
          to: 'model-2',
          kind: 'one-to-many',
        },
      ],
      layout: {},
    });
    render(
      <ProjectStoreContext.Provider value={store}>
        <ReactFlowProvider>
          <RelationHarness />
        </ReactFlowProvider>
      </ProjectStoreContext.Provider>,
    );

    const relationType = await screen.findByRole('combobox', {
      name: 'Relation type',
    });
    expect(document.querySelector('.react-flow__edge-path')).toHaveAttribute(
      'marker-end',
      expect.stringContaining('url('),
    );
    await user.selectOptions(relationType, 'many-to-many');

    expect(store.getSnapshot().relations[0].kind).toBe('many-to-many');
  });

  it('displays validation messages on an invalid relation', async () => {
    const store = new ProjectStore();
    render(
      <ProjectStoreContext.Provider value={store}>
        <ReactFlowProvider>
          <RelationHarness validationIssues={['Relation target is invalid']} />
        </ReactFlowProvider>
      </ProjectStoreContext.Provider>,
    );

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Relation target is invalid',
    );
    expect(screen.getByLabelText('Relation type')).toBeInTheDocument();
  });
});
