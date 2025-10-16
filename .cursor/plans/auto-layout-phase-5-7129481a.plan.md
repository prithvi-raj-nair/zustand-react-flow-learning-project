<!-- 7129481a-a523-4c98-ba1c-4f48a05f76e0 98e69617-486a-4118-9860-4de41a91fa7a -->
# Phase 5: Auto-Layout Implementation

## Brainstorming Discussion Summary

### Initial Challenge
Phase 5 requirements called for auto-arranging nodes to avoid overlaps, but the interaction was complex and difficult to visualize clearly. The requirements specified:
- Default: Try to place new nodes in available space below parent within certain constraints (vertical padding range, max horizontal distance)
- If no space available: Move nearby nodes recursively to create space
- Rearranging should happen on a need basis only

### Key Design Questions & Decisions

**1. When should auto-layout trigger?**
- Decision: All three scenarios
  - When adding a new child node
  - When deleting nodes (to compact and recenter)
  - When user manually drags nodes (to prevent overlaps)
- Reasoning: Comprehensive approach ensures overlaps never occur regardless of user action

**2. How should we search for available space for new nodes?**
- Decision: Right-first placement (all existing children on the left)
- Reasoning: Natural left-to-right reading order; existing children maintain their positions while new children extend rightward

**3. When a node needs to be moved to make space:**
- Decision: Hybrid approach
  - Move the blocking node and its entire subtree together (preserves user's manual adjustments to subtree structure)
  - After moving, check if anything in the moved subtree now overlaps with other nodes
  - Recursively correct any new overlaps created by the move
- Reasoning: Balances preservation of user intent (subtree relationships) with overlap prevention

**4. What should happen to manually positioned nodes?**
- Decision: Auto-move any node if needed to prevent overlaps
- Reasoning: Overlap prevention is the primary goal, but the algorithm tries to preserve subtree structures wherever possible

**5. Progressive drift problem:**
- Challenge: As trees grow, children spread horizontally, causing parents to drift away from their original positions
- Solution: Parent recentering algorithm
  - After any layout operation, calculate horizontal center of all children
  - Reposition parent to be centered above that range
  - Apply bottom-up (children first, then parents) so grandparents center above repositioned children
  - Creates natural hierarchical centering effect that prevents drift

**6. Dynamic horizontal search range:**
- Challenge: Fixed search range doesn't account for varying family sizes
- Solution: Scale search range with subtree complexity
  - Base range: ±250px for small families
  - Expand based on number of children and their subtree sizes
  - Larger families get wider search areas naturally
  
**7. Subtree-aware spacing:**
- Key insight from user: Spacing should depend not just on sibling count, but on subtree size
- If a child has a large subtree, its sibling needs more horizontal distance to avoid overlap
- Solution: Calculate subtree bounds (width/height) for each node before positioning
- Use these bounds to determine proper spacing between siblings

**8. Animation/transitions:**
- Decision: Smooth CSS transitions (0.3s ease-out)
- Reasoning: Without animation, sudden position changes would be disorienting

**9. Infinite loop prevention:**
- Decision: Max iteration limit (10 passes), then trigger full reset layout
- Reasoning: If overlap resolution creates cascading overlaps beyond threshold, better to start fresh with clean hierarchical layout
- Bonus: Reset layout function can also be exposed as manual "Reset Layout" button for users

**10. Layout performance:**
- Decision: Run full layout on all operations (no viewport optimization)
- Reasoning: Start with simple, correct implementation; optimize later if needed for large trees

## Overview

Implement automatic node positioning that prevents overlaps, maintains hierarchical structure, and adapts to subtree complexity. Layout triggers on add/delete/drag operations.

## Core Algorithm Components

### 1. Subtree Bounds Calculation (`src/store.js`)

Add helper function `calculateSubtreeBounds(nodeId, tree)`:

- Recursively calculate width/height of entire subtree
- Returns `{ width, height, minX, maxX, minY, maxY }`
- Considers all descendants' positions
- Used for collision detection and spacing calculations

### 2. Collision Detection (`src/store.js`)

Add `checkNodesOverlap(node1Bounds, node2Bounds, padding)`:

- Compare bounding boxes with configurable padding
- Default padding: 30px (node width 220px + 30px = 250px total)
- Returns boolean indicating collision

### 3. Available Position Search (`src/store.js`)

Add `findAvailablePositionForChild(parentId, tree)`:

- Calculate vertical placement: 150-200px below parent
- Calculate subtree-aware horizontal range:
  - Measure width needed for all existing children's subtrees
  - Search right-first from last child position + spacing
  - If no space right, try left from first child
- Returns `{ x, y }` or null if no immediate space

### 4. Subtree Movement (`src/store.js`)

Add `moveSubtree(nodeId, deltaX, deltaY, tree)`:

- Move node and all descendants by delta
- Preserve relative positions within subtree
- Return updated tree and list of moved node IDs

### 5. Overlap Resolution with Iteration Limit (`src/store.js`)

Add `resolveAllOverlaps(tree, maxIterations = 10)`:

- Detect all overlapping node pairs
- For each overlap, move the rightmost node (with subtree) further right
- Recursively check for new overlaps created by moves
- If exceeds maxIterations, call `resetLayout(tree)`
- Returns updated tree

### 6. Parent Recentering (`src/store.js`)

Add `recenterParentsBottomUp(affectedNodeIds, tree)`:

- Starting from deepest nodes, work up to root
- For each parent: center horizontally above all children
- Formula: `parent.x = (minChildX + maxChildX) / 2`
- Ensures hierarchical visual balance

### 7. Full Reset Layout (`src/store.js`)

Add `resetLayout(tree)`:

- Performs complete tree layout from scratch
- Uses hierarchical layering (BFS by depth)
- Layer 0 (root): center at origin
- Layer N: position children considering subtree widths
  - Calculate space needed for each child's subtree
  - Distribute children evenly with proper spacing
- Bottom-up parent recentering after positioning all nodes

### 8. Integration Points

**Update `addChild` action:**

```javascript
1. Find available position using findAvailablePositionForChild
2. If null, resolve overlaps to create space
3. Add child at found position
4. Resolve any new overlaps
5. Recenter parent and ancestors
```

**Update `deleteNode` action:**

```javascript
1. Delete node and descendants (existing logic)
2. Recenter parent of deleted node bottom-up
```

**Update `handleNodesChange` in CanvasPage.jsx:**

```javascript
1. Apply position change (existing logic)
2. On drag end, check for overlaps
3. If overlap detected, resolve it
4. Recenter affected parents
```

### 9. Smooth Transitions (`src/pages/CanvasPage.jsx`)

Add CSS transitions to node positioning:

- Apply `transition: transform 0.3s ease-out` to node wrapper
- React Flow's position changes will animate smoothly
- Alternative: use `animated` prop on ReactFlow nodes

### 10. Reset Layout Button (`src/pages/CanvasPage.jsx`)

Add button to UI near Controls:

- Calls `resetLayout` from store
- Provides manual escape hatch for users
- Useful if auto-layout creates undesired arrangement

## Configuration Constants (`src/store.js`)

```javascript
const LAYOUT_CONFIG = {
  nodeWidth: 220,
  nodeHeight: 120,
  minVerticalGap: 150,
  maxVerticalGap: 200,
  horizontalPadding: 30,
  baseHorizontalSpacing: 250,
  maxLayoutIterations: 10
}
```

## Files to Modify

1. **`src/store.js`** - Add all layout functions and integrate into existing actions
2. **`src/pages/CanvasPage.jsx`** - Add overlap detection on drag, smooth transitions, reset button

## Testing Checklist

- Add child to node with many siblings → positions correctly without overlap
- Delete node → parent recenters above remaining children  
- Drag node onto another → both nodes move to resolve overlap
- Create deep tree (4+ levels) → parents center above descendants
- Add children to siblings → subtree widths properly considered
- Trigger max iterations → reset layout fires and creates clean layout
- Reset Layout button → reorganizes entire tree cleanly

### To-dos

- [ ] Add subtree bounds calculation, collision detection, and position search helper functions to store.js
- [ ] Implement subtree movement and overlap resolution with iteration limiting
- [ ] Add parent recentering and full reset layout functions
- [ ] Update addChild and deleteNode actions to trigger layout algorithms
- [ ] Add overlap detection and resolution to drag end handler in CanvasPage
- [ ] Add smooth transitions and Reset Layout button to CanvasPage
- [ ] Test all scenarios: add, delete, drag, deep trees, iteration limit