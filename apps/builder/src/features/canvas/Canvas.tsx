import {
  addEdge,
  Background,
  Controls,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useReactFlow,
  useNodesState,
  type XYPosition,
  type Connection,
} from '@xyflow/react';
import { useEffect, useState } from 'react';
import '@xyflow/react/dist/style.css';
import { validate } from '@brume/generator/validate';
import { projectSchema } from '@brume/shared';
import { ModelBlock, type ModelNode } from '../model-block/ModelBlock';
import { BLOCK_DRAG_TYPE, BlockPalette } from './BlockPalette';
import {
  arrangeModelNodes,
  createModelNode,
  getNextModelPosition,
} from './nodeFactory';
import { createCanvasProject } from './canvasProject';
import {
  createRelationEdge,
  RelationEdge,
  type RelationEdgeData,
  type RelationEdgeModel,
} from './RelationEdge';
import { mapValidationIssuesToCanvas } from './validationIssues';

const nodeTypes = { model: ModelBlock };
const edgeTypes = { relation: RelationEdge };

function sameMessages(first: string[] | undefined, second: string[]) {
  return (
    (first?.length ?? 0) === second.length &&
    second.every((message, index) => first?.[index] === message)
  );
}

function CanvasContent() {
  const [nodes, setNodes, onNodesChange] = useNodesState<ModelNode>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<RelationEdgeModel>([]);
  const [modelSearch, setModelSearch] = useState('');
  const { screenToFlowPosition, fitView } = useReactFlow<ModelNode>();
  const query = modelSearch.trim().toLowerCase();
  const searchResults = query
    ? nodes.filter((node) => node.data.label.toLowerCase().includes(query))
    : [];

  const validationKey = JSON.stringify({
    models: nodes.map((node) => ({
      id: node.id,
      label: node.data.label,
      fields: node.data.fields,
    })),
    relations: edges.map((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      kind: edge.data?.kind,
    })),
  });

  useEffect(() => {
    let cancelled = false;
    const project = createCanvasProject(nodes, edges);
    const parsed = projectSchema.safeParse(project);

    try {
      const issues = parsed.success
        ? validate(parsed.data).map((issue) => ({
            path: issue.path,
            message: issue.message,
          }))
        : parsed.error.issues.map((issue) => ({
            path: issue.path.filter(
              (segment): segment is string | number =>
                typeof segment === 'string' || typeof segment === 'number',
            ),
            message: issue.message,
          }));

      if (cancelled) return;

      const targets = mapValidationIssuesToCanvas(issues, nodes, edges);

      setNodes((currentNodes) => {
        let changed = false;
        const nextNodes = currentNodes.map((node) => {
          const messages = targets.modelIssues.get(node.id) ?? [];
          if (sameMessages(node.data.validationIssues, messages)) return node;

          changed = true;
          const data = { ...node.data };
          delete data.validationIssues;
          return {
            ...node,
            data: messages.length
              ? { ...data, validationIssues: messages }
              : data,
          };
        });
        return changed ? nextNodes : currentNodes;
      });

      setEdges((currentEdges) => {
        let changed = false;
        const nextEdges = currentEdges.map((edge) => {
          const messages = targets.relationIssues.get(edge.id) ?? [];
          if (sameMessages(edge.data?.validationIssues, messages)) return edge;

          changed = true;
          const data: RelationEdgeData = {
            ...edge.data,
            kind: edge.data?.kind ?? 'one-to-many',
            ...(messages.length ? { validationIssues: messages } : {}),
          };
          return { ...edge, data };
        });
        return changed ? nextEdges : currentEdges;
      });
    } catch {
      if (!cancelled) {
        setNodes((currentNodes) =>
          currentNodes.map((node) => {
            if (!node.data.validationIssues) return node;
            const data = { ...node.data };
            delete data.validationIssues;
            return { ...node, data };
          }),
        );
        setEdges((currentEdges) =>
          currentEdges.map((edge) => {
            if (!edge.data?.validationIssues) return edge;
            const data = { ...edge.data };
            delete data.validationIssues;
            return { ...edge, data };
          }),
        );
      }
    }

    return () => {
      cancelled = true;
    };
  }, [validationKey, setEdges, setNodes]);

  function handleConnect(connection: Connection) {
    const newEdge = createRelationEdge(connection, edges);
    if (newEdge === null) {
      return;
    }

    setEdges((currentEdges) => addEdge(newEdge, currentEdges));
  }

  function handleDragOver(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  }

  function addModelNode(position: XYPosition) {
    setNodes((currentNodes) => [...currentNodes, createModelNode(position)]);
  }

  function handleCreateBlock(type: 'model') {
    if (type !== 'model') {
      return;
    }

    setNodes((currentNodes) => [
      ...currentNodes,
      createModelNode(getNextModelPosition(currentNodes)),
    ]);
  }

  function handleArrangeModels() {
    setNodes((currentNodes) => arrangeModelNodes(currentNodes));
  }

  function focusModel(node: ModelNode) {
    void fitView({ nodes: [node], padding: 0.3, duration: 250 });
  }

  function handleDrop(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault();
    if (event.dataTransfer.getData(BLOCK_DRAG_TYPE) !== 'model') {
      return;
    }

    addModelNode(screenToFlowPosition({ x: event.clientX, y: event.clientY }));
  }

  return (
    <div
      data-testid="canvas-drop-zone"
      onDragOver={handleDragOver}
      onDrop={handleDrop}
      style={{ width: '100%', height: '100%' }}
    >
      <ReactFlow
        nodes={nodes}
        onNodesChange={onNodesChange}
        nodeTypes={nodeTypes}
        edges={edges}
        onEdgesChange={onEdgesChange}
        onConnect={handleConnect}
        edgeTypes={edgeTypes}
      >
        <Background />
        <Controls />
        <Panel position="top-left">
          <BlockPalette onCreateBlock={handleCreateBlock} />
        </Panel>
        <Panel position="top-right">
          <div
            style={{
              display: 'grid',
              gap: '8px',
              minWidth: '220px',
              padding: '10px',
              border: '1px solid #cbd5e1',
              borderRadius: '8px',
              background: '#ffffff',
              boxShadow: '0 6px 18px rgba(15, 23, 42, 0.08)',
            }}
          >
            <label style={{ display: 'grid', gap: '4px', fontSize: '12px' }}>
              <span>Search models</span>
              <input
                className="nodrag nopan"
                type="search"
                aria-label="Search models"
                placeholder="Model name"
                value={modelSearch}
                onChange={(event) => setModelSearch(event.target.value)}
              />
            </label>
            {query && (
              <div aria-live="polite">
                {searchResults.length === 0 ? (
                  <p>No models found</p>
                ) : (
                  <ul
                    style={{
                      display: 'grid',
                      gap: '4px',
                      maxHeight: '160px',
                      margin: 0,
                      padding: 0,
                      overflowY: 'auto',
                      listStyle: 'none',
                    }}
                  >
                    {searchResults.map((node) => (
                      <li key={node.id}>
                        <button
                          className="nodrag nopan"
                          type="button"
                          onClick={() => focusModel(node)}
                        >
                          {node.data.label}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            <button
              className="nodrag nopan"
              type="button"
              onClick={handleArrangeModels}
            >
              Arrange models
            </button>
          </div>
        </Panel>
      </ReactFlow>
    </div>
  );
}

/**
 * Interactive node editor built on React Flow.
 *
 * @remarks
 * The parent must give the component an explicit size: React Flow
 * fills its container and renders nothing if that container has no
 * height.
 *
 * Nodes live in local state only and are lost when the component unmounts.
 */
export function Canvas() {
  return (
    <ReactFlowProvider>
      <CanvasContent />
    </ReactFlowProvider>
  );
}
