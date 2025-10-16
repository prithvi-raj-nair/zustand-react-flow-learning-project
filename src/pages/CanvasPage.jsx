import { useMemo, useEffect, useCallback, useRef } from 'react'
import ReactFlow, { Background, Controls, MiniMap, Handle, Position, useNodesState, useEdgesState } from 'reactflow'
import 'reactflow/dist/style.css'
import { useTreeStore } from '../store'

/**
 * CanvasPage
 * -----------------
 * Phase 2 goal:
 * - Add functionality to "Add child" button to create new nodes
 * - Connect parent and child nodes with smoothstep edges
 * - Maintain tree structure in Zustand store with bidirectional sync to React Flow
 * - Prompt user for node value when adding a child
 *
 * Data flow:
 * - Tree in Zustand = source of truth for data and relationships
 * - React Flow hooks = handle user interactions smoothly
 * - Conversion functions transform tree → nodes/edges for rendering
 * - Position changes sync back from React Flow → tree
 */

/**
 * treeToNodes
 * -----------
 * Converts tree structure to React Flow nodes array.
 * Extracts id, type, position, and data from each tree node.
 */
function treeToNodes(tree) {
  return Object.values(tree).map((node) => ({
    id: node.id,
    type: node.type,
    position: node.position,
    data: node.data
  }))
}

/**
 * treeToEdges
 * -----------
 * Converts tree structure to React Flow edges array.
 * Creates a smoothstep edge from each parent to each of its children.
 * Edges go from parent's bottom handle to child's top handle.
 */
function treeToEdges(tree) {
  const edges = []
  
  Object.values(tree).forEach((node) => {
    node.childIds.forEach((childId) => {
      edges.push({
        id: `e-${node.id}-${childId}`,
        source: node.id,
        target: childId,
        type: 'smoothstep'
      })
    })
  })
  
  return edges
}

function PhaseOneNode({ data, id }) {
  /**
   * Custom node UI. React Flow injects "data" and "id" via the node's definition.
   * Phase 2: Add child button is now functional.
   * Phase 3: Edit button is now functional with cascading total value updates.
   * Phase 4: Delete button is now functional, removing node and all descendants.
   */
  const addChild = useTreeStore((state) => state.addChild)
  const editNodeValue = useTreeStore((state) => state.editNodeValue)
  const deleteNode = useTreeStore((state) => state.deleteNode)

  const handleAddChild = () => {
    const value = prompt('Enter node value:')
    if (value !== null && value.trim() !== '') {
      const nodeValue = parseInt(value, 10)
      if (!isNaN(nodeValue)) {
        addChild(id, nodeValue)
      } else {
        alert('Please enter a valid number')
      }
    }
  }

  const handleEdit = () => {
    const value = prompt('Enter new node value:', data.nodeValue)
    if (value !== null && value.trim() !== '') {
      const newNodeValue = parseInt(value, 10)
      if (!isNaN(newNodeValue)) {
        editNodeValue(id, newNodeValue)
      } else {
        alert('Please enter a valid number')
      }
    }
  }

  const handleDelete = () => {
    const confirmed = window.confirm('Delete this node and all its children?')
    if (confirmed) {
      deleteNode(id)
    }
  }

  return (
    <div
      style={{
        width: 220,
        padding: 12,
        borderRadius: 8,
        border: '1px solid #3a3a3a',
        background: '#2a2a2a',
        color: 'white',
        boxShadow: '0 2px 8px rgba(0,0,0,0.25)',
        transition: 'transform 0.3s ease-out',
      }}
    >
      {/* Connection handles for edges (top = target, bottom = source) */}
      <Handle type="target" position={Position.Top} style={{ background: '#888' }} />

      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
        <div style={{ fontSize: 12, opacity: 0.8 }}>Node value</div>
        <div style={{ fontWeight: 700 }}>{data?.nodeValue}</div>
      </div>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 4 }}>
        <div style={{ fontSize: 12, opacity: 0.8 }}>Total value</div>
        <div style={{ fontWeight: 700 }}>{data?.totalValue}</div>
      </div>

      {/* Action buttons: All buttons are functional as of Phase 4 */}
      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <button onClick={handleAddChild} title="Add child" style={{ flex: 1 }}>Add child</button>
        <button onClick={handleEdit} title="Edit value" style={{ flex: 1 }}>Edit</button>
        <button onClick={handleDelete} title="Delete" style={{ width: 40 }}>X</button>
      </div>

      <Handle type="source" position={Position.Bottom} style={{ background: '#888' }} />
    </div>
  )
}

// Define nodeTypes at module scope so its reference remains stable across StrictMode remounts.
const nodeTypes = { phaseOneNode: PhaseOneNode }

export default function CanvasPage() {
  /**
   * Phase 2: Bidirectional state management
   * ----------------------------------------
   * 1. Tree in Zustand store is the source of truth
   * 2. Derive nodes/edges from tree using conversion functions
   * 3. Use React Flow hooks for smooth user interactions
   * 4. Sync position changes back to tree when dragging completes
   */
  
  // Get tree and actions from Zustand store
  const tree = useTreeStore((state) => state.tree)
  const updateNodePosition = useTreeStore((state) => state.updateNodePosition)
  const resetLayoutAction = useTreeStore((state) => state.resetLayoutAction)

  // Derive nodes and edges from tree structure
  const nodesFromTree = useMemo(() => treeToNodes(tree), [tree])
  const edgesFromTree = useMemo(() => treeToEdges(tree), [tree])

  // Initialize React Flow state with tree-derived data
  const [nodes, setNodes, onNodesChange] = useNodesState(nodesFromTree)
  const [edges, setEdges, onEdgesChange] = useEdgesState(edgesFromTree)

  // Track positions during dragging to avoid updating tree on every movement
  const draggedPositionsRef = useRef({})

  // Sync tree changes → React Flow state
  // When tree structure changes (e.g., new child added), update React Flow nodes/edges
  useEffect(() => {
    setNodes(treeToNodes(tree))
    setEdges(treeToEdges(tree))
  }, [tree, setNodes, setEdges])

  // Sync React Flow position changes → tree
  // Track positions during drag, sync to tree only when drag completes
  const handleNodesChange = useCallback(
    (changes) => {
      onNodesChange(changes) // Apply changes to React Flow state first
      
      // Sync position changes back to tree
      changes.forEach((change) => {
        if (change.type === 'position') {
          if (change.dragging && change.position) {
            // During drag: Store position in ref (don't update tree yet to avoid re-renders)
            draggedPositionsRef.current[change.id] = change.position
          } else if (change.dragging === false) {
            // Drag complete: Sync the final position from ref to tree
            const finalPosition = draggedPositionsRef.current[change.id]
            if (finalPosition) {
              updateNodePosition(change.id, finalPosition)
              delete draggedPositionsRef.current[change.id]
            }
          }
        }
      })
    },
    [onNodesChange, updateNodePosition]
  )

  return (
    <div style={{ position: 'relative', width: '100%' }}>
      {/* Reset Layout Button */}
      <div style={{ position: 'absolute', top: 10, right: 10, zIndex: 10 }}>
        <button
          onClick={resetLayoutAction}
          style={{
            padding: '8px 16px',
            background: '#4a4a4a',
            color: 'white',
            border: '1px solid #666',
            borderRadius: 4,
            cursor: 'pointer',
            fontSize: 14,
            fontWeight: 500,
          }}
          onMouseOver={(e) => e.target.style.background = '#5a5a5a'}
          onMouseOut={(e) => e.target.style.background = '#4a4a4a'}
        >
          Reset Layout
        </button>
      </div>

      <div
        style={{
          width: '100%',
          height: 'calc(100vh - 100px)',
          minHeight: 480,
          borderRadius: 8,
          overflow: 'hidden',
          border: '1px solid #333',
        }}
      >
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          onNodesChange={handleNodesChange}
          onEdgesChange={onEdgesChange}
          fitView
          style={{ width: '100%', height: '100%' }}
        >
          {/* Quality-of-life helpers for orientation and basic interactions */}
          <MiniMap pannable zoomable />
          <Controls />
          <Background variant="dots" gap={16} size={1} />
        </ReactFlow>
      </div>
    </div>
  )
}


