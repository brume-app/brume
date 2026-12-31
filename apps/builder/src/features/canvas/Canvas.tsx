import {
  Background,
  Controls,
  MiniMap,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useReactFlow,
  type NodeChangeset,
  type EdgeChangeset,
  type XYPosition,
  type Connection,
  type OnBeforeDelete,
} from '@xyflow/react';
import type { Relation } from '@brume/shared';
import { useEffect, useMemo, useRef, useState } from 'react';
import '@xyflow/react/dist/style.css';
import { validate } from '@brume/generator/validate';
import { projectSchema } from '@brume/shared';
import { mapValidationIssuesToCanvas } from './validationIssues';
import { ModelBlock, type ModelNode } from '../model-block/ModelBlock';
import { BLOCK_DRAG_TYPE, BlockPalette } from './BlockPalette';
import {
  arrangeModelNodes,
  createModelNode,
  deriveCanvasNodes,
  deriveModelNodes,
  nextModelPosition,
  prunePointerDraggingNodeIds,
} from './nodeFactory';
import {
  createRelationEdge,
  RelationEdge,
  type RelationEdgeModel,
} from './RelationEdge';
import { ProjectStore } from './projectStore';
import {
  ProjectStoreContext,
  useProjectSnapshot,
  useProjectStore,
} from './projectStoreContext';

const nodeTypes = { model: ModelBlock };
const edgeTypes = { relation: RelationEdge };

function sameMessages(first: string[] | undefined, second: string[]): boolean {
  return (
    (first?.length ?? 0) === second.length &&
    second.every((message, index) => first?.[index] === message)
  );
}

/** Indicates if an edge removal should be persisted separately. */
export function shouldDeleteRelationIndependently(
  relation: Relation | undefined,
  deletingModelIds: ReadonlySet<string>,
) {
  return (
    relation === undefined ||
    (!deletingModelIds.has(relation.from) && !deletingModelIds.has(relation.to))
  );
}

function CanvasContent() {
  const store = useProjectStore();
  const project = useProjectSnapshot(store);
  const { screenToFlowPosition, fitView } = useReactFlow<ModelNode>();
  const projectNodes = useMemo<ModelNode[]>(
    () => deriveModelNodes(project),
    [project],
  );
  const projectEdges = useMemo<RelationEdgeModel[]>(
    () =>
      project.relations
        .filter(
          (relation) =>
            project.models.some((model) => model.id === relation.from) &&
            project.models.some((model) => model.id === relation.to),
        )
        .map((relation) => ({
          id: relation.id,
          source: relation.from,
          target: relation.to,
          type: 'relation',
          data: { kind: relation.kind },
        })),
    [project],
  );
  const [edges, setEdges] = useEdgesState<RelationEdgeModel>(projectEdges);
  const [localNodePositions, setLocalNodePositions] = useState(
    () => new Map<string, XYPosition>(),
  );
  const [selectedNodeIds, setSelectedNodeIds] = useState(
    () => new Set<string>(),
  );
  const [nodeMeasurements, setNodeMeasurements] = useState(
    () => new Map<string, NonNullable<ModelNode['measured']>>(),
  );
  const [modelValidationIssues, setModelValidationIssues] = useState(
    () => new Map<string, string[]>(),
  );
  const nodes = useMemo(
    () =>
      deriveCanvasNodes(
        projectNodes,
        localNodePositions,
        selectedNodeIds,
        nodeMeasurements,
      ).map((node) => {
        const validationIssues = modelValidationIssues.get(node.id) ?? [];
        if (sameMessages(node.data.validationIssues, validationIssues)) {
          return node;
        }

        const data = { ...node.data };
        if (validationIssues.length === 0) delete data.validationIssues;
        else data.validationIssues = validationIssues;
        return { ...node, data };
      }),
    [
      projectNodes,
      localNodePositions,
      selectedNodeIds,
      nodeMeasurements,
      modelValidationIssues,
    ],
  );
  const [modelSearch, setModelSearch] = useState('');
  const pointerDraggingNodeIds = useRef(new Set<string>());
  const deletingModelIds = useRef(new Set<string>());
  const query = modelSearch.trim().toLowerCase();
  const searchResults = query
    ? nodes.filter((node) => node.data.model.name.toLowerCase().includes(query))
    : [];

  const handleBeforeDelete: OnBeforeDelete<
    ModelNode,
    RelationEdgeModel
  > = async ({ nodes: nodesToDelete }) => {
    for (const node of nodesToDelete) {
      deletingModelIds.current.add(node.id);
    }
    return true;
  };

  useEffect(() => {
    const projectNodeById = new Map(
      projectNodes.map((node) => [node.id, node]),
    );
    prunePointerDraggingNodeIds(pointerDraggingNodeIds.current, projectNodes);

    setLocalNodePositions((current) => {
      let next: Map<string, XYPosition> | undefined;
      for (const [id, position] of current) {
        const projectNode = projectNodeById.get(id);
        if (
          !projectNode ||
          (!pointerDraggingNodeIds.current.has(id) &&
            projectNode.position.x === position.x &&
            projectNode.position.y === position.y)
        ) {
          next ??= new Map(current);
          next.delete(id);
        }
      }
      return next ?? current;
    });
    setSelectedNodeIds((current) => {
      const next = new Set(
        [...current].filter((id) => projectNodeById.has(id)),
      );
      return next.size === current.size ? current : next;
    });
    setNodeMeasurements((current) => {
      const next = new Map(
        [...current].filter(([id]) => projectNodeById.has(id)),
      );
      return next.size === current.size ? current : next;
    });
  }, [projectNodes]);

  useEffect(() => {
    setEdges((currentEdges) => {
      const currentById = new Map(currentEdges.map((edge) => [edge.id, edge]));
      return projectEdges.map((edge) => {
        const current = currentById.get(edge.id);
        return current
          ? { ...current, ...edge, selected: current.selected }
          : edge;
      });
    });
  }, [projectEdges, setEdges]);

  useEffect(() => {
    const parsed = projectSchema.safeParse(project);
    let issues;

    if (parsed.success) {
      issues = validate(parsed.data);
    } else {
      issues = parsed.error.issues.map((issue) => ({
        path: issue.path.filter(
          (segment): segment is string | number =>
            typeof segment === 'string' || typeof segment === 'number',
        ),
        message: issue.message,
      }));
    }

    const targets = mapValidationIssuesToCanvas(
      issues,
      project.models,
      project.relations.map((relation) => ({
        id: relation.id,
        source: relation.from,
        target: relation.to,
      })),
    );

    setModelValidationIssues(targets.modelIssues);

    setEdges((currentEdges) =>
      currentEdges.map((edge) => {
        const validationIssues = targets.relationIssues.get(edge.id) ?? [];
        if (sameMessages(edge.data?.validationIssues, validationIssues)) {
          return edge;
        }

        const data = { ...edge.data, kind: edge.data?.kind ?? 'one-to-many' };
        if (validationIssues.length === 0) {
          delete data.validationIssues;
        } else {
          data.validationIssues = validationIssues;
        }
        return { ...edge, data };
      }),
    );
  }, [project, setEdges]);

  function handleConnect(connection: Connection) {
    const newEdge = createRelationEdge(connection, edges);
    if (newEdge === null) {
      return;
    }

    if (!newEdge.data) return;
    store.addRelation({
      id: newEdge.id,
      from: newEdge.source,
      to: newEdge.target,
      kind: newEdge.data.kind,
    });
  }

  function handleDragOver(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  }

  function addModelNode(position: XYPosition) {
    store.addModel(createModelNode(position), position);
  }

  function handleCreateBlock(type: 'model') {
    if (type !== 'model') {
      return;
    }

    const position = nextModelPosition(nodes);
    store.addModel(createModelNode(position), position);
  }

  function handleArrangeModels() {
    const arrangedNodes = arrangeModelNodes(nodes);
    store.updateLayouts(
      Object.fromEntries(arrangedNodes.map((node) => [node.id, node.position])),
    );
  }

  function focusModel(node: ModelNode) {
    void fitView({ nodes: [node], padding: 0.3, duration: 250 });
  }

  function handleDrop(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault();
    if (event.dataTransfer.getData(BLOCK_DRAG_TYPE) !== 'model') {
      return;
    }

    addModelNode(
      screenToFlowPosition({
        x: Number.isFinite(event.clientX) ? event.clientX : 320,
        y: Number.isFinite(event.clientY) ? event.clientY : 240,
      }),
    );
  }

  function handleNodesChange(changes: NodeChangeset<ModelNode>) {
    const nodeChanges = changes.toArray();
    for (const change of nodeChanges) {
      if (change.type === 'remove') {
        pointerDraggingNodeIds.current.delete(change.id);
        pointerDraggingNodeIds.current.delete(change.id);
        setSelectedNodeIds((current) => {
          const next = new Set(current);
          next.delete(change.id);
          return next;
        });
        setLocalNodePositions((current) => {
          const next = new Map(current);
          next.delete(change.id);
          return next;
        });
        setNodeMeasurements((current) => {
          const next = new Map(current);
          next.delete(change.id);
          return next;
        });
        store.deleteModel(change.id);
        deletingModelIds.current.delete(change.id);
      } else if (change.type === 'select') {
        setSelectedNodeIds((current) => {
          const next = new Set(current);
          if (change.selected) next.add(change.id);
          else next.delete(change.id);
          return next;
        });
      } else if (change.type === 'position') {
        if (change.dragging === true) {
          pointerDraggingNodeIds.current.add(change.id);
        }
        const position = change.position;
        if (position && pointerDraggingNodeIds.current.has(change.id)) {
          setLocalNodePositions((current) => {
            const next = new Map(current);
            next.set(change.id, position);
            return next;
          });
        } else if (position) {
          store.updateLayouts({ [change.id]: position }, false);
        }
      } else if (change.type === 'dimensions') {
        const dimensions = change.dimensions;
        if (!dimensions) continue;
        setNodeMeasurements((current) => {
          const next = new Map(current);
          next.set(change.id, dimensions);
          return next;
        });
      }
    }
  }

  function handleEdgesChange(changes: EdgeChangeset<RelationEdgeModel>) {
    setEdges((currentEdges) => changes.applyTo(currentEdges));
    for (const change of changes.toArray()) {
      if (change.type !== 'remove') continue;

      const relation = project.relations.find(({ id }) => id === change.id);
      if (
        shouldDeleteRelationIndependently(relation, deletingModelIds.current)
      ) {
        store.deleteRelation(change.id);
      }
    }
  }

  function handleNodeDragStop(
    _event: MouseEvent | TouchEvent,
    _node: ModelNode,
    draggedNodes: ModelNode[],
  ) {
    store.updateLayouts(
      Object.fromEntries(draggedNodes.map((node) => [node.id, node.position])),
    );
    for (const node of draggedNodes) {
      pointerDraggingNodeIds.current.delete(node.id);
    }
  }

  function handleNodeDragStart(
    _event: MouseEvent | TouchEvent,
    _node: ModelNode,
    draggedNodes: ModelNode[],
  ) {
    for (const node of draggedNodes) {
      pointerDraggingNodeIds.current.add(node.id);
    }
  }

  function handleShortcuts(event: KeyboardEvent) {
    const target = event.target;
    if (
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement ||
      (target instanceof HTMLElement && target.isContentEditable)
    ) {
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      if (event.shiftKey) store.redo();
      else store.undo();
    }
  }

  useEffect(() => {
    window.addEventListener('keydown', handleShortcuts);
    return () => window.removeEventListener('keydown', handleShortcuts);
  }, [store]);

  return (
    <div
      data-testid="canvas-drop-zone"
      onDragOver={handleDragOver}
      onDrop={handleDrop}
      style={{ width: '100%', height: '100%' }}
    >
      <ReactFlow
        nodes={nodes}
        onNodesChange={handleNodesChange}
        onBeforeDelete={handleBeforeDelete}
        nodeTypes={nodeTypes}
        edges={edges}
        onEdgesChange={handleEdgesChange}
        onConnect={handleConnect}
        onNodeDragStart={handleNodeDragStart}
        onNodeDragStop={handleNodeDragStop}
        edgeTypes={edgeTypes}
      >
        <Background />
        <Controls />
        <MiniMap />
        <Panel position="top-left">
          <BlockPalette onCreateBlock={handleCreateBlock} />
        </Panel>
        <Panel position="top-right">
          <div
            aria-label="Canvas actions"
            style={{
              display: 'grid',
              gap: '8px',
              minWidth: '220px',
              padding: '8px',
              background: 'white',
            }}
          >
            <button
              type="button"
              onClick={store.undo}
              disabled={!store.canUndo()}
            >
              Undo
            </button>
            <button
              type="button"
              onClick={store.redo}
              disabled={!store.canRedo()}
            >
              Redo
            </button>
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
                          {node.data.model.name}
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
        <Panel position="bottom-left">
          <div
            aria-label="Keyboard shortcuts"
            style={{
              padding: '8px',
              marginLeft: '54px',
              background: 'white',
              fontSize: '12px',
            }}
          >
            <strong>Shortcuts</strong>
            <div>Undo: Ctrl/Cmd+Z</div>
            <div>Redo: Ctrl/Cmd+Shift+Z</div>
            <div>Delete selected: Backspace</div>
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
 */
export function Canvas() {
  const [store] = useState(() => new ProjectStore());

  return (
    <ProjectStoreContext.Provider value={store}>
      <ReactFlowProvider>
        <CanvasContent />
      </ReactFlowProvider>
    </ProjectStoreContext.Provider>
  );
}
