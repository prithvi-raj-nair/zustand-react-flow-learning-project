## Phase 1 – Learnings

React flow core concepts overview
https://reactflow.dev/learn/concepts/terms-and-definitions

### Basic overview

- **Nodes**: Visual units on the canvas. Each node has an `id`, `type`, `position`, and `data`. Nodes can be controlled or uncontrolled, draggable/selectable, and rendered via custom React components registered in `nodeTypes`.
- **Handles**: Connection anchors rendered inside a node. Each handle has a `type` (`source` or `target`) and optional `id` for multiple handles per node. Validations (`isValidConnection`) and per-handle connectability control what can be linked.
- **Edges**: Objects that connect a `source` handle to a `target` handle (`{ id, source, sourceHandle, target, targetHandle, type, ... }`). Edge types/style/markers are customizable. Create via `onConnect`, and manage state with `useEdgesState`/`applyEdgeChanges`.
- **Connection line**: The temporary line shown while dragging from a handle before dropping. It reflects validation (allowed/blocked), can snap, and is customizable via `connectionLineComponent`.
- **Viewport**: Pan/zoom state of the canvas. Users interact via mouse/touch or UI (`Controls`). Programmatic control via `useReactFlow`/`ReactFlowInstance` methods like `setCenter`, `zoomIn/zoomOut`, `fitView`, and coordinate helpers `screenToFlowPosition`/`flowToScreenPosition`.

- **Basic canvas setup**: Used `ReactFlow` with `MiniMap`, `Controls`, and `Background`, and `fitView` for a sensible initial viewport.
- **Custom node component**: Built `PhaseOneNode` showing two values (Node value, Total value) and three non-functional buttons (Add child, Edit, Delete). Exposed via `nodeTypes` mapping.
- **Initial graph**: One node (`id: n-1`) with `position: { x: 100, y: 100 }` and `data: { nodeValue: 5, totalValue: 5 }`. Edges are empty for this phase.
- **Dragging behavior**:
  - React Flow abstracts pointer/drag into change objects; nodes move on drag by applying those changes.
  - In controlled mode, we used `useNodesState` so drag updates flow through `onNodesChange` into React state.
  - Example:

```jsx
const [nodes, , onNodesChange] = useNodesState(initialNodes)
<ReactFlow nodes={nodes} onNodesChange={onNodesChange} />
```


### Node state options

- **Uncontrolled** (zero-code drag, library manages internal state):

```jsx
<ReactFlow
  defaultNodes={initialNodes}
  defaultEdges={[]}
  nodesDraggable
/>
```

- **Controlled (explicit but simple)** (you own `nodes` state and apply changes):

```jsx
import { useState } from 'react'
import ReactFlow, { applyNodeChanges } from 'reactflow'

const [nodes, setNodes] = useState(initialNodes)
function onNodesChange(changes) {
  setNodes((nds) => applyNodeChanges(changes, nds))
}

<ReactFlow nodes={nodes} onNodesChange={onNodesChange} />
```

- **Convenience controlled** (helper hook wires the handler for you):

```jsx
import { useNodesState } from 'reactflow'

const [nodes, , onNodesChange] = useNodesState(initialNodes)
<ReactFlow nodes={nodes} onNodesChange={onNodesChange} />
```

### Related toggles and per-node control

- **Global toggles**:
  - `nodesDraggable`: enable/disable dragging for all nodes
  - `nodesConnectable`: allow connecting edges to nodes
  - `elementsSelectable`: enable box/click selection

- **Per-node control**:
  - Set `draggable` on a node to override the global toggle for that node only:

```jsx
{
  id: 'n-1',
  type: 'phaseOneNode',
  position: { x: 100, y: 100 },
  data: { nodeValue: 5, totalValue: 5 },
  draggable: false, // this node cannot be dragged
}
```

- **Drag callbacks (side effects/analytics/custom rules)**:
  - `onNodeDragStart`, `onNodeDrag`, `onNodeDragStop`

- **Snapping**:
  - `snapToGrid`, `snapGrid={[x, y]}` to snap node movement to a grid while dragging

### Change objects

- **What they are**: React Flow emits “change objects” describing proposed updates to nodes/edges from user interactions (e.g., drag, select, add/remove, dimensions).
- **Controlled mode behavior**: In controlled mode, React Flow does not mutate your `nodes`; it emits changes via `onNodesChange`. If you don’t apply them, nothing moves.
- **You can still inspect them**: Even if you don’t apply changes, you can log them to see what React Flow is generating.

Example: log changes without applying them
```jsx
<ReactFlow
  nodes={nodes}
  onNodesChange={(changes) => {
    console.log('node changes', changes);
    // onNodesChange(changes); //not applying changes by commenting out
  }}
/>
```

Example payload you’ll see during drag:
```json
[
  {
    "id": "n-1",
    "type": "position",
    "dragging": true,
    "positionAbsolute": { "x": 114.86637494938464, "y": 89.23469400216976 },
    "position": { "x": 114.86637494938464, "y": 89.23469400216976 }
  }
]
```

- **Common fields**:
  - **id**: node/edge identifier
  - **type**: change type (e.g., `position`, `select`, `add`, `remove`, `dimensions`)
  - **position / positionAbsolute**: proposed coordinates (absolute differs with nested groups)
  - **dragging**: `true` while dragging; `false` on drop

---

## Phase 2 – Add Child Button and Tree State Management

### Goal
Implement "Add child" button functionality to create parent-child node relationships with smoothstep edges, using Zustand for tree state management with bidirectional sync between the tree and React Flow.

### Architecture Decision: Tree-Based State Management

**Why store React Flow fields (position, type, data) in the tree?**

We decided to store all React Flow-related fields directly in our tree structure rather than maintaining separate data structures. This approach offers:

1. **Single source of truth**: All node information lives in one place (Zustand store)
2. **Auto-layout readiness**: Future auto-layout (Phase 5) requires contextual information like parent position, sibling count, and depth — much easier when everything is in the tree
3. **Persistence-ready**: If we want to save/load canvas state, everything is already structured
4. **Simpler synchronization**: No need to merge two separate structures for different purposes

**Tree structure:**
```javascript
tree: {
  'n-1': {
    id: 'n-1',
    type: 'phaseOneNode',
    position: { x: 100, y: 100 },
    data: { nodeValue: 5, totalValue: 5 },
    parentId: null,    // null for root, id string for children
    childIds: []       // array of child node IDs
  }
}
```

### Implementation Components

#### 1. Zustand Store (`src/store.js`)

Created a Zustand store with:
- **Tree state**: Object keyed by node ID, storing all node properties and relationships
- **`addChild(parentId, nodeValue)`**: Creates new child node with calculated position
  - Generates unique ID using timestamp: `n-${Date.now()}`
  - Positions children horizontally: `parent.x + (childIndex * 250)`
  - Positions children vertically below parent: `parent.y + 150`
  - Updates parent's `childIds` array
- **`updateNodePosition(nodeId, position)`**: Updates node position when dragged

#### 2. Conversion Functions

Two pure functions transform tree structure into React Flow format:

**`treeToNodes(tree)`**: Converts tree to nodes array
```javascript
function treeToNodes(tree) {
  return Object.values(tree).map((node) => ({
    id: node.id,
    type: node.type,
    position: node.position,
    data: node.data
  }))
}
```

**`treeToEdges(tree)`**: Generates edges from parent-child relationships
```javascript
function treeToEdges(tree) {
  const edges = []
  Object.values(tree).forEach((node) => {
    node.childIds.forEach((childId) => {
      edges.push({
        id: `e-${node.id}-${childId}`,
        source: node.id,
        target: childId,
        type: 'smoothstep'  // Required edge type from Phase 2 spec
      })
    })
  })
  return edges
}
```

#### 3. Bidirectional Sync Pattern

The bidirectional sync uses two React hooks that serve distinct purposes:

**Tree → React Flow (data changes):**
1. **`useEffect` (Tree → React Flow sync)**
   - Watches the Zustand `tree` for changes
   - When tree updates (e.g., `addChild` called), pushes those changes to React Flow's internal state
   - Without it: Adding children would update the tree but not appear on canvas
   - **Dependency array**: Includes `tree`, `setNodes`, and `setEdges`
     - `tree`: The actual value that triggers the sync
     - `setNodes`/`setEdges`: Setter functions from `useNodesState`/`useEdgesState` hooks
     - These setters are **stable references** (never change between renders), so technically the effect would work without them
     - However, React's exhaustive-deps rule requires listing ALL values used inside the effect
     - Following this rule prevents ESLint warnings and future-proofs against refactoring mistakes

```javascript
// Derive initial state from tree
const nodesFromTree = useMemo(() => treeToNodes(tree), [tree])
const edgesFromTree = useMemo(() => treeToEdges(tree), [tree])

// Initialize React Flow hooks
const [nodes, setNodes, onNodesChange] = useNodesState(nodesFromTree)
const [edges, setEdges, onEdgesChange] = useEdgesState(edgesFromTree)

// Sync tree changes (like adding children) to React Flow
useEffect(() => {
  setNodes(treeToNodes(tree))
  setEdges(treeToEdges(tree))
}, [tree, setNodes, setEdges])
```

**React Flow → Tree (position changes):**

This is where we encountered a critical bug (see below).

2. **`useCallback` (React Flow → Tree sync)**
   - Creates a memoized handler that syncs position changes back to the tree
   - Applies changes to React Flow first (smooth dragging), then updates tree when drag completes
   - Without it: Dragging would work but positions wouldn't persist to the tree
   - **Performance benefit**: Maintains same function reference across re-renders
     - React Flow uses this reference for internal optimizations
     - Without `useCallback`, a new function would be created every render, potentially causing unnecessary re-renders in React Flow's components
   - **Dependency array**: Includes `onNodesChange` and `updateNodePosition` because they're both used inside the callback

**Why both are needed:**
- `useEffect` handles one direction: Tree changes → React Flow updates
- `useCallback` handles the opposite: React Flow interactions → Tree updates
- Together they create complete bidirectional sync where the tree remains the source of truth while React Flow handles smooth interactions

##### Problem Encountered: Position Sync Bug on adding child

**The bug:** When adding a child node, all dragged node positions would reset to their original locations.

**Root cause:** Misunderstanding React Flow's position change event structure.

During testing, we discovered that React Flow's position change events work differently than expected:
- **During drag** (`dragging: true`): The event includes `position: { x, y }`
- **After drag** (`dragging: false`): The event has `position: undefined`

Our initial implementation only synced when `dragging: false`, but at that point the position was already undefined, so it never got saved to the tree. When a child was added, the tree re-rendered nodes, and positions reset.

**The solution:** Two-stage sync strategy using a ref

```javascript
// Track positions during drag (doesn't trigger re-renders)
const draggedPositionsRef = useRef({})

const handleNodesChange = useCallback((changes) => {
  onNodesChange(changes) // Apply to React Flow first
  
  changes.forEach((change) => {
    if (change.type === 'position') {
      if (change.dragging && change.position) {
        // Stage 1: Store position in ref during drag
        draggedPositionsRef.current[change.id] = change.position
      } else if (change.dragging === false) {
        // Stage 2: Sync final position from ref to tree when drag completes
        const finalPosition = draggedPositionsRef.current[change.id]
        if (finalPosition) {
          updateNodePosition(change.id, finalPosition)
          delete draggedPositionsRef.current[change.id]
        }
      }
    }
  })
}, [onNodesChange, updateNodePosition])
```

**Why this works:**
1. **Captures position when available**: Stores position in ref during drag when React Flow provides it
2. **Defers tree update**: Only updates tree when drag completes, avoiding re-renders during drag
3. **Preserves positions**: When adding children triggers tree re-render, positions are already saved
4. **Clean memory**: Deletes from ref after syncing to tree

**Key Learnings**

1. **React Flow's change events have timing nuances**: Position data is only available during drag (`dragging: true`), not after (`dragging: false`)
2. **Refs for intermediate state**: Use refs to store transient state that shouldn't trigger re-renders
3. **Bidirectional sync requires care**: Tree updates must not overwrite unsaved React Flow state
4. **Conversion functions keep concerns separated**: Tree manages logic, React Flow manages rendering
5. **Smoothstep edges work by default**: No custom edge configuration needed, just specify `type: 'smoothstep'`


#### 4. Add Child Button Implementation

Updated `PhaseOneNode` component:
- Added `id` prop (React Flow injects this automatically)
- Connected to Zustand's `addChild` action
- Used browser's `prompt()` for simplicity (Phase 2 spec)
- Validates numeric input before creating child

```javascript
function PhaseOneNode({ data, id }) {
  const addChild = useTreeStore((state) => state.addChild)
  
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
  
  return (
    <div>
      {/* ... */}
      <button onClick={handleAddChild}>Add child</button>
    </div>
  )
}
```
### Testing Results

Verified functionality:
- ✅ Adding child to root node creates child with edge
- ✅ Adding multiple children to same parent (horizontal positioning)
- ✅ Creating nested trees (3+ levels deep)
- ✅ Dragging nodes preserves position through tree updates
- ✅ Edges render as smoothstep connecting bottom → top handles
- ✅ All buttons functional except Edit and Delete (Phase 3/4)

---

## Phase 3 – Total Value Calculation and Edit Functionality

### Goal
Implement dynamic total value calculation when nodes are created, and add edit functionality that cascades updates to all descendant nodes.

### Requirements
- Total value for new nodes = parent's totalValue + new node's nodeValue
- Root node's total value = its own nodeValue (parent total is treated as 0)
- Edit button prompts user for new value
- Editing a node recalculates its total and all descendants' totals

### Implementation

#### 1. Fixed `addChild` Total Value Calculation

Updated the calculation in `src/store.js` (line 65):
```javascript
data: { 
  nodeValue, 
  totalValue: parent.data.totalValue + nodeValue
}
```

Now when a child is created, its total value properly includes the parent's accumulated total plus its own value.

#### 2. Added `editNodeValue` Action

New action in `src/store.js` that handles value editing with cascading updates:

**Algorithm:**
1. Update the edited node's `nodeValue`
2. Recalculate the edited node's `totalValue`:
   - If root (no parent): `totalValue = nodeValue`
   - If has parent: `totalValue = parent.totalValue + nodeValue`
3. Use BFS (breadth-first search) to traverse all descendants
4. For each descendant, recalculate: `totalValue = parent.totalValue + nodeValue`

**Key implementation details:**
- Uses a queue-based BFS to ensure parents are updated before their children
- Creates a shallow copy of the tree to make immutable updates
- Helper function `recalculateTotal` computes new total based on parent's total

```javascript
editNodeValue: (nodeId, newNodeValue) => {
  set((state) => {
    const updatedTree = { ...state.tree }
    
    // Helper to recalculate a node's total based on its parent
    const recalculateTotal = (nId) => {
      const n = updatedTree[nId]
      const parent = n.parentId ? updatedTree[n.parentId] : null
      const parentTotal = parent ? parent.data.totalValue : 0
      
      updatedTree[nId] = {
        ...n,
        data: {
          ...n.data,
          totalValue: parentTotal + n.data.nodeValue
        }
      }
    }

    // Update edited node's value
    updatedTree[nodeId] = {
      ...node,
      data: { ...node.data, nodeValue: newNodeValue }
    }
    
    // Recalculate edited node
    recalculateTotal(nodeId)
    
    // BFS through all descendants
    const queue = [...updatedTree[nodeId].childIds]
    while (queue.length > 0) {
      const childId = queue.shift()
      recalculateTotal(childId)
      queue.push(...updatedTree[childId].childIds)
    }

    return { tree: updatedTree }
  })
}
```

#### 3. Connected Edit Button

Updated `PhaseOneNode` component in `src/pages/CanvasPage.jsx`:
- Added `editNodeValue` from Zustand store
- Created `handleEdit` function that:
  - Shows browser `prompt()` with current value
  - Validates numeric input
  - Calls `editNodeValue` if valid
- Connected Edit button to `handleEdit`

```javascript
const editNodeValue = useTreeStore((state) => state.editNodeValue)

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
```

### Key Learnings

1. **Cascading updates require tree traversal**: When a node's value changes, all descendants must be recalculated because their totals depend on ancestor totals
2. **BFS ensures correct order**: Processing children level-by-level guarantees parents are updated before their children
3. **Immutable updates in Zustand**: Create shallow copies of the tree and update nodes immutably
4. **Root nodes are special cases**: Root nodes have no parent, so their total equals their value (parent total = 0)

---

## Phase 4 – Delete Node Functionality

### Goal
Implement delete functionality that removes a node and its entire subtree (all children, grandchildren, etc.) from the tree.

### Requirements
- X button deletes the node and all descendants
- Parent's `childIds` array is updated to remove the deleted node
- Confirmation dialog before deletion
- React Flow automatically syncs when tree updates

### Implementation

#### 1. Added `deleteNode` Action

New action in `src/store.js` that handles node deletion:

**Algorithm:**
1. Validate node exists
2. Collect all descendant IDs using BFS traversal
3. If node has a parent, remove node from parent's `childIds` array
4. Delete the node and all descendants from tree object
5. Return updated tree

**Key implementation details:**
- Uses a `Set` to store all IDs to delete (prevents duplicates)
- BFS queue traversal ensures all descendants are collected
- Creates shallow copy of tree for immutable updates
- Uses `delete` operator to remove nodes from tree object
- Uses `filter` to remove node from parent's childIds

#### 2. Connected Delete Button

Updated `PhaseOneNode` component in `src/pages/CanvasPage.jsx`:
- Added `deleteNode` from Zustand store
- Created `handleDelete` function that:
  - Shows browser `confirm()` dialog for safety
  - Calls `deleteNode(id)` if confirmed
- Connected X button to `handleDelete`

```javascript
const deleteNode = useTreeStore((state) => state.deleteNode)

const handleDelete = () => {
  const confirmed = window.confirm('Delete this node and all its children?')
  if (confirmed) {
    deleteNode(id)
  }
}

// In JSX:
<button onClick={handleDelete} title="Delete" style={{ width: 40 }}>X</button>
```

### Key Learnings

1. **Set data structure prevents duplicates**: Using `Set` for collecting IDs ensures each node is only deleted once
2. **BFS collects all descendants**: Queue-based traversal ensures we find all nodes in the subtree
3. **Parent cleanup is critical**: Must remove deleted node from parent's childIds to maintain tree integrity
4. **Bidirectional sync handles edges**: No special edge cleanup needed—conversion functions automatically skip deleted nodes
5. **Confirmation dialogs improve UX**: `window.confirm()` prevents accidental data loss

---

## Phase 5 – Auto-Layout Implementation

### Goal
Implement automatic node positioning that prevents overlaps, maintains hierarchical structure, and adapts to subtree complexity. Layout triggers on add/delete/drag operations.

### Requirements
- Automatically arrange nodes to avoid overlaps
- Trigger layout on: adding children, deleting nodes, and dragging nodes
- Maintain hierarchical structure with proper spacing
- Recenter parents above their children
- Provide manual Reset Layout button
- Smooth CSS transitions for position changes

### Architecture Overview

The auto-layout system consists of several interconnected algorithms:

1. **Subtree bounds calculation** - Recursively calculates bounding boxes for collision detection
2. **Collision detection** - Identifies overlapping nodes with configurable padding
3. **Overlap resolution** - Iteratively resolves overlaps by moving nodes, with fallback to full reset
4. **Parent recentering** - Centers parents horizontally above their children (bottom-up)
5. **Full reset layout** - Complete tree reorganization using hierarchical layering
6. **Ancestor-descendant awareness** - Skips overlap checks for nodes in parent-child relationships

### Key Design Decisions

#### 1. Ancestor-Descendant Exclusion
**Challenge**: Parent and child nodes naturally occupy nearby vertical space, causing false overlap detection.

**Solution**: Implemented `isAncestorOrDescendant()` helper that checks if two nodes have any ancestor-descendant relationship, not just direct parent-child. This prevents false positives when:
- A grandchild is positioned below its parent
- Deeply nested subtrees extend vertically
- Nodes are part of the same lineage

**Why it matters**: Without this, adding a grandchild would trigger infinite overlap resolution as the algorithm tries to "fix" a natural vertical arrangement.

#### 2. Iteration Limiting with Reset Fallback
**Challenge**: Complex overlap scenarios can create cascading adjustments that never converge.

**Solution**: `resolveAllOverlaps()` limits iterations to 10, then triggers `resetLayout()` for a fresh start.

**Configuration**:
```javascript
const LAYOUT_CONFIG = {
  nodeWidth: 220,
  nodeHeight: 120,
  minVerticalGap: 200,      // Increased for better visual spacing
  maxVerticalGap: 250,      // Increased for better visual spacing
  horizontalPadding: 80,    // Increased for clearer separation
  baseHorizontalSpacing: 300, // Increased for more breathing room
  maxLayoutIterations: 10
}
```

**Spacing rationale**: After initial implementation, spacing was increased by 50px across all dimensions to improve visual clarity and create a more spacious, readable tree structure.

#### 3. Subtree-Aware Positioning
**Key insight**: Spacing between siblings must account for subtree sizes, not just node count.

**Implementation**: `calculateSubtreeBounds()` recursively measures width/height of entire subtrees, which `resetLayout()` uses to determine proper horizontal spacing.

#### 4. Bottom-Up Parent Recentering
**Challenge**: When children move or are added/removed, parents should stay centered above them.

**Solution**: `recenterParentsBottomUp()` processes nodes from deepest level to root, ensuring:
- Children are positioned first
- Parents center above their final child positions
- Grandparents center above repositioned children
- Natural hierarchical balance

**Algorithm**:
```javascript
1. Build depth map of all nodes
2. Identify affected parents (parents of changed nodes + ancestors)
3. Sort parents by depth (deepest first)
4. For each parent:
   - Calculate horizontal range of children
   - Position parent at center: (minChildX + maxChildX) / 2
```

### Implementation Details

#### Helper Functions

**`calculateSubtreeBounds(nodeId, tree)`**
- Recursively traverses all descendants
- Returns `{ width, height, minX, maxX, minY, maxY }`
- Used for collision detection and spacing calculations

**`checkNodesOverlap(bounds1, bounds2, padding)`**
- Compares bounding boxes with configurable padding (default 80px)
- Returns boolean indicating collision

**`isAncestorOrDescendant(node1Id, node2Id, tree)`**
- Walks up parent chain from both nodes
- Returns true if either is ancestor of the other
- Critical for avoiding false overlap detections

**`findAvailablePositionForChild(parentId, tree)`**
- Searches for space to place new child
- Right-first placement (extends rightward from existing children)
- Returns `{x, y}` or null if no immediate space

**`moveSubtree(nodeId, deltaX, deltaY, tree)`**
- Moves node and all descendants together
- Preserves relative positions within subtree
- Returns updated tree and list of moved node IDs

**`resolveAllOverlaps(tree, maxIterations)`**
- Iteratively detects and resolves overlaps
- Moves rightmost node of each overlapping pair
- Skips ancestor-descendant pairs
- Falls back to `resetLayout()` after 10 iterations

**`recenterParentsBottomUp(affectedNodeIds, tree)`**
- Recenters parents above their children
- Works from deepest nodes to root
- Ensures hierarchical visual balance

**`resetLayout(tree)`**
- Complete tree layout from scratch
- Uses BFS to organize nodes by depth layers
- Positions root at origin
- Distributes children with subtree-aware spacing
- Applies bottom-up parent recentering

### Integration Points

#### Updated `addChild` Action
```javascript
1. Find available position using findAvailablePositionForChild
2. If null, use default position calculation
3. Add child to tree
4. Resolve any overlaps created by new node
5. Recenter parent and ancestors
```

#### Updated `deleteNode` Action
```javascript
1. Delete node and descendants (existing BFS logic)
2. If parent exists, recenter parent and ancestors bottom-up
```

#### Updated `updateNodePosition` (Drag Handler)
```javascript
1. Update node position in tree
2. Check for overlaps with dragged node
3. Skip ancestor-descendant relationships
4. If overlap detected, resolve it
5. Recenter affected parents
```

### UI Enhancements

#### Smooth Transitions
Added CSS transition to node wrapper in `PhaseOneNode`:
```javascript
transition: 'transform 0.3s ease-out'
```

**Result**: Node position changes animate smoothly rather than jumping instantly.

#### Reset Layout Button
Added button to `CanvasPage` that calls `resetLayoutAction`:
```javascript
<button onClick={resetLayoutAction}>Reset Layout</button>
```

**Purpose**: Provides manual escape hatch if auto-layout creates undesired arrangement.

### Bug Fixes

#### Issue: False Overlap Detection
**Problem**: When adding a grandchild, the algorithm detected overlap between the grandchild's subtree and its uncle (parent's sibling), triggering max iterations and forcing reset layout.

**Root Cause**: Overlap detection only skipped direct parent-child pairs, not general ancestor-descendant relationships.

**Solution**: Implemented `isAncestorOrDescendant()` helper that walks the entire parent chain to detect any ancestor-descendant relationship, not just immediate parent-child.

**Before**:
```javascript
// Only checked direct parent-child
if (node1.parentId === id2 || node2.parentId === id1) continue
```

**After**:
```javascript
// Checks entire ancestor chain
if (isAncestorOrDescendant(id1, id2, currentTree)) continue
```

### Testing Results

Verified functionality:
- ✅ Adding child to parent positions correctly without overlap
- ✅ Adding multiple children creates proper horizontal spacing
- ✅ Creating deep trees (3+ levels) works without triggering max iterations
- ✅ Deleting nodes triggers parent recentering
- ✅ Reset Layout button reorganizes tree cleanly
- ✅ Parent nodes center above their children automatically
- ✅ Smooth CSS transitions animate position changes
- ✅ Ancestor-descendant relationships excluded from overlap detection

### Key Learnings

1. **Hierarchical relationships require special overlap handling**: Parent-child and ancestor-descendant pairs naturally occupy nearby space and should be excluded from overlap detection

2. **Iteration limiting prevents infinite loops**: Complex scenarios can create cascading overlaps; limiting iterations with a fallback ensures the system always reaches a stable state

3. **Bottom-up processing matters**: Recentering parents from deepest to root ensures children are positioned before their parents attempt to center

4. **Subtree-aware spacing prevents overlaps**: Horizontal spacing must account for entire subtree widths, not just individual node positions

5. **Manual reset provides escape hatch**: Even with auto-layout, users may want to trigger a clean reorganization manually

6. **CSS transitions improve UX**: Animating position changes makes auto-layout feel polished rather than jarring

7. **Walking ancestor chains is essential**: Simple parent-child checks are insufficient; must traverse entire lineage to avoid false positives

