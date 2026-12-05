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
import { useState } from 'react';
import '@xyflow/react/dist/style.css';
import { ModelBlock, type ModelNode } from '../model-block/ModelBlock';
import { BLOCK_DRAG_TYPE, BlockPalette } from './BlockPalette';
import { createNewModelNode } from './modelFactory';
import { arrangeModelNodes } from './nodeFactory';
import {
  createRelationEdge,
  RelationEdge,
  type RelationEdgeModel,
} from './RelationEdge';

const nodeTypes = { model: ModelBlock };
const edgeTypes = { relation: RelationEdge };

function CanvasContent() {
  const [nodes, setNodes, onNodesChange] = useNodesState<ModelNode>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<RelationEdgeModel>([]);
  const [modelSearch, setModelSearch] = useState('');
  const { screenToFlowPosition, fitView } = useReactFlow<ModelNode>();
  const query = modelSearch.trim().toLowerCase();
  const searchResults = query
    ? nodes.filter((node) => node.data.name.toLowerCase().includes(query))
    : [];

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
    setNodes((currentNodes) => [
      ...currentNodes,
      createNewModelNode(currentNodes.length + 1, position),
    ]);
  }

  function handleCreateBlock(type: 'model') {
    if (type !== 'model') {
      return;
    }

    setNodes((currentNodes) => {
      const index = currentNodes.length;
      return [
        ...currentNodes,
        createNewModelNode(index + 1, {
          x: 80 + (index % 4) * 320,
          y: 80 + Math.floor(index / 4) * 220,
        }),
      ];
    });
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
                          {node.data.name}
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
