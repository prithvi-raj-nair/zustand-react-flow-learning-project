import { create } from 'zustand'

/**
 * Tree Store
 * -----------
 * Manages the tree data structure that represents parent-child relationships
 * and all node data. This is the single source of truth for the node tree.
 * 
 * Each tree node contains:
 * - id: unique identifier
 * - type: React Flow node type
 * - position: { x, y } coordinates on canvas
 * - data: { nodeValue, totalValue } for display
 * - parentId: null for root, or id of parent node
 * - childIds: array of child node ids
 */

/**
 * Layout Configuration
 * --------------------
 * Constants for auto-layout algorithm
 */
const LAYOUT_CONFIG = {
  nodeWidth: 220,
  nodeHeight: 120,
  minVerticalGap: 200,
  maxVerticalGap: 250,
  horizontalPadding: 80,
  baseHorizontalSpacing: 300,
  maxLayoutIterations: 10
}

/**
 * calculateSubtreeBounds
 * ----------------------
 * Recursively calculates the bounding box of a node and all its descendants.
 * Returns { width, height, minX, maxX, minY, maxY }
 */
function calculateSubtreeBounds(nodeId, tree) {
  const node = tree[nodeId]
  if (!node) return null

  let minX = node.position.x
  let maxX = node.position.x + LAYOUT_CONFIG.nodeWidth
  let minY = node.position.y
  let maxY = node.position.y + LAYOUT_CONFIG.nodeHeight

  // Recursively include all descendants
  node.childIds.forEach((childId) => {
    const childBounds = calculateSubtreeBounds(childId, tree)
    if (childBounds) {
      minX = Math.min(minX, childBounds.minX)
      maxX = Math.max(maxX, childBounds.maxX)
      minY = Math.min(minY, childBounds.minY)
      maxY = Math.max(maxY, childBounds.maxY)
    }
  })

  return {
    width: maxX - minX,
    height: maxY - minY,
    minX,
    maxX,
    minY,
    maxY
  }
}

/**
 * checkNodesOverlap
 * -----------------
 * Checks if two node bounding boxes overlap with specified padding.
 */
function checkNodesOverlap(bounds1, bounds2, padding = LAYOUT_CONFIG.horizontalPadding) {
  return !(
    bounds1.maxX + padding <= bounds2.minX ||
    bounds2.maxX + padding <= bounds1.minX ||
    bounds1.maxY + padding <= bounds2.minY ||
    bounds2.maxY + padding <= bounds1.minY
  )
}

/**
 * findAvailablePositionForChild
 * ------------------------------
 * Searches for an available position for a new child node.
 * Returns { x, y } or null if no immediate space found.
 */
function findAvailablePositionForChild(parentId, tree) {
  const parent = tree[parentId]
  if (!parent) return null

  const verticalOffset = LAYOUT_CONFIG.minVerticalGap
  const baseY = parent.position.y + verticalOffset

  // If no children, place centered below parent
  if (parent.childIds.length === 0) {
    return {
      x: parent.position.x,
      y: baseY
    }
  }

  // Calculate bounds of all existing children
  const childrenBounds = parent.childIds.map(childId => ({
    id: childId,
    bounds: calculateSubtreeBounds(childId, tree)
  }))

  // Try placing to the right of the rightmost child
  const rightmostChild = childrenBounds.reduce((max, child) => 
    (child.bounds.maxX > max.bounds.maxX) ? child : max
  )

  const newX = rightmostChild.bounds.maxX + LAYOUT_CONFIG.horizontalPadding
  const newBounds = {
    minX: newX,
    maxX: newX + LAYOUT_CONFIG.nodeWidth,
    minY: baseY,
    maxY: baseY + LAYOUT_CONFIG.nodeHeight
  }

  // Check if this position overlaps with any existing nodes
  let hasOverlap = false
  for (const nodeId in tree) {
    if (nodeId === parentId || parent.childIds.includes(nodeId)) continue
    const bounds = calculateSubtreeBounds(nodeId, tree)
    if (bounds && checkNodesOverlap(newBounds, bounds)) {
      hasOverlap = true
      break
    }
  }

  if (!hasOverlap) {
    return { x: newX, y: baseY }
  }

  return null // No immediate space available
}

/**
 * moveSubtree
 * -----------
 * Moves a node and all its descendants by deltaX and deltaY.
 * Returns updated tree and list of moved node IDs.
 */
function moveSubtree(nodeId, deltaX, deltaY, tree) {
  const updatedTree = { ...tree }
  const movedIds = []

  const queue = [nodeId]
  while (queue.length > 0) {
    const currentId = queue.shift()
    const node = updatedTree[currentId]
    
    if (node) {
      updatedTree[currentId] = {
        ...node,
        position: {
          x: node.position.x + deltaX,
          y: node.position.y + deltaY
        }
      }
      movedIds.push(currentId)
      queue.push(...node.childIds)
    }
  }

  return { tree: updatedTree, movedIds }
}

/**
 * isAncestorOrDescendant
 * ----------------------
 * Checks if node1 is an ancestor or descendant of node2
 */
function isAncestorOrDescendant(node1Id, node2Id, tree) {
  // Check if node1 is ancestor of node2
  let current = tree[node2Id]
  while (current && current.parentId) {
    if (current.parentId === node1Id) return true
    current = tree[current.parentId]
  }
  
  // Check if node2 is ancestor of node1
  current = tree[node1Id]
  while (current && current.parentId) {
    if (current.parentId === node2Id) return true
    current = tree[current.parentId]
  }
  
  return false
}

/**
 * resolveAllOverlaps
 * ------------------
 * Detects and resolves all overlapping nodes iteratively.
 * If exceeds maxIterations, calls resetLayout.
 * Skips ancestor-descendant pairs as they naturally overlap vertically.
 */
function resolveAllOverlaps(tree, maxIterations = LAYOUT_CONFIG.maxLayoutIterations) {
  let currentTree = { ...tree }
  let iteration = 0

  while (iteration < maxIterations) {
    // Find all overlapping pairs
    const nodeIds = Object.keys(currentTree)
    let foundOverlap = false

    for (let i = 0; i < nodeIds.length; i++) {
      for (let j = i + 1; j < nodeIds.length; j++) {
        const id1 = nodeIds[i]
        const id2 = nodeIds[j]
        
        // Skip ancestor-descendant relationships (they naturally overlap vertically)
        if (isAncestorOrDescendant(id1, id2, currentTree)) {
          continue
        }
        
        const bounds1 = calculateSubtreeBounds(id1, currentTree)
        const bounds2 = calculateSubtreeBounds(id2, currentTree)

        if (bounds1 && bounds2 && checkNodesOverlap(bounds1, bounds2)) {
          foundOverlap = true
          
          // Move the rightmost node further right
          const moveId = bounds1.minX > bounds2.minX ? id1 : id2
          const deltaX = LAYOUT_CONFIG.baseHorizontalSpacing
          
          const result = moveSubtree(moveId, deltaX, 0, currentTree)
          currentTree = result.tree
          break
        }
      }
      if (foundOverlap) break
    }

    if (!foundOverlap) {
      return currentTree // No more overlaps
    }

    iteration++
  }

  // Exceeded max iterations, trigger full reset
  console.warn('Max layout iterations exceeded, triggering reset layout')
  return resetLayout(currentTree)
}

/**
 * recenterParentsBottomUp
 * -----------------------
 * Recenters parent nodes above their children, working from deepest to root.
 */
function recenterParentsBottomUp(affectedNodeIds, tree) {
  const updatedTree = { ...tree }
  
  // Build depth map
  const depthMap = {}
  const calculateDepth = (nodeId, depth = 0) => {
    depthMap[nodeId] = depth
    const node = updatedTree[nodeId]
    if (node && node.childIds.length > 0) {
      node.childIds.forEach(childId => calculateDepth(childId, depth + 1))
    }
  }
  
  // Calculate depths for all nodes
  Object.keys(updatedTree).forEach(nodeId => {
    const node = updatedTree[nodeId]
    if (node.parentId === null) {
      calculateDepth(nodeId)
    }
  })

  // Get all parent nodes that need recentering
  const parentsToRecenter = new Set()
  affectedNodeIds.forEach(nodeId => {
    const node = updatedTree[nodeId]
    if (node && node.parentId) {
      parentsToRecenter.add(node.parentId)
      // Also add ancestors
      let current = updatedTree[node.parentId]
      while (current && current.parentId) {
        parentsToRecenter.add(current.parentId)
        current = updatedTree[current.parentId]
      }
    }
  })

  // Sort parents by depth (deepest first)
  const sortedParents = Array.from(parentsToRecenter).sort((a, b) => 
    (depthMap[b] || 0) - (depthMap[a] || 0)
  )

  // Recenter each parent
  sortedParents.forEach(parentId => {
    const parent = updatedTree[parentId]
    if (parent && parent.childIds.length > 0) {
      const childPositions = parent.childIds.map(childId => 
        updatedTree[childId]?.position.x || 0
      )
      const minChildX = Math.min(...childPositions)
      const maxChildX = Math.max(...childPositions.map((x, i) => 
        x + LAYOUT_CONFIG.nodeWidth
      ))
      const centerX = (minChildX + maxChildX) / 2 - LAYOUT_CONFIG.nodeWidth / 2

      updatedTree[parentId] = {
        ...parent,
        position: {
          ...parent.position,
          x: centerX
        }
      }
    }
  })

  return updatedTree
}

/**
 * resetLayout
 * -----------
 * Performs complete tree layout from scratch using hierarchical layering.
 */
function resetLayout(tree) {
  const updatedTree = { ...tree }
  
  // Find root nodes
  const rootIds = Object.keys(updatedTree).filter(
    nodeId => updatedTree[nodeId].parentId === null
  )

  if (rootIds.length === 0) return updatedTree

  // BFS to organize nodes by depth
  const layers = []
  const visited = new Set()
  const queue = rootIds.map(id => ({ id, depth: 0 }))

  while (queue.length > 0) {
    const { id, depth } = queue.shift()
    if (visited.has(id)) continue
    visited.add(id)

    if (!layers[depth]) layers[depth] = []
    layers[depth].push(id)

    const node = updatedTree[id]
    if (node) {
      node.childIds.forEach(childId => {
        queue.push({ id: childId, depth: depth + 1 })
      })
    }
  }

  // Position root at origin
  rootIds.forEach((rootId, index) => {
    updatedTree[rootId] = {
      ...updatedTree[rootId],
      position: { x: index * LAYOUT_CONFIG.baseHorizontalSpacing, y: 0 }
    }
  })

  // Position each layer
  for (let depth = 1; depth < layers.length; depth++) {
    const layerNodes = layers[depth]
    
    layerNodes.forEach(nodeId => {
      const node = updatedTree[nodeId]
      const parent = updatedTree[node.parentId]
      
      if (parent) {
        // Calculate position based on parent and siblings
        const siblingIndex = parent.childIds.indexOf(nodeId)
        const siblingCount = parent.childIds.length
        
        // Calculate subtree widths for proper spacing
        const subtreeWidths = parent.childIds.map(childId => {
          const bounds = calculateSubtreeBounds(childId, updatedTree)
          return bounds ? bounds.width : LAYOUT_CONFIG.nodeWidth
        })
        
        // Position siblings with proper spacing
        let currentX = parent.position.x
        for (let i = 0; i < siblingIndex; i++) {
          currentX += subtreeWidths[i] + LAYOUT_CONFIG.horizontalPadding
        }
        
        updatedTree[nodeId] = {
          ...node,
          position: {
            x: currentX,
            y: parent.position.y + LAYOUT_CONFIG.minVerticalGap
          }
        }
      }
    })
  }

  // Bottom-up parent recentering
  const allNodeIds = Object.keys(updatedTree)
  return recenterParentsBottomUp(allNodeIds, updatedTree)
}

export const useTreeStore = create((set) => ({
  tree: {
    'n-1': {
      id: 'n-1',
      type: 'phaseOneNode',
      position: { x: 100, y: 100 },
      data: { nodeValue: 5, totalValue: 5 },
      parentId: null,
      childIds: []
    }
  },

  /**
   * addChild
   * --------
   * Creates a new child node under the specified parent with auto-layout.
   * Uses layout algorithms to find available position and resolve overlaps.
   * 
   * @param {string} parentId - ID of the parent node
   * @param {number} nodeValue - Value for the new node
   */
  addChild: (parentId, nodeValue) => {
    set((state) => {
      const parent = state.tree[parentId]
      if (!parent) {
        console.error(`Parent node ${parentId} not found`)
        return state
      }

      // Generate unique ID using timestamp
      const newNodeId = `n-${Date.now()}`
      
      // Find available position or use default
      let childPosition = findAvailablePositionForChild(parentId, state.tree)
      
      if (!childPosition) {
        // No immediate space, use default position
        childPosition = {
          x: parent.position.x + (parent.childIds.length * LAYOUT_CONFIG.baseHorizontalSpacing),
          y: parent.position.y + LAYOUT_CONFIG.minVerticalGap
        }
      }

      // Add the new child to tree
      let updatedTree = {
        ...state.tree,
        [newNodeId]: {
          id: newNodeId,
          type: 'phaseOneNode',
          position: childPosition,
          data: { 
            nodeValue, 
            totalValue: parent.data.totalValue + nodeValue
          },
          parentId,
          childIds: []
        },
        [parentId]: {
          ...parent,
          childIds: [...parent.childIds, newNodeId]
        }
      }

      // Resolve any overlaps created by the new node
      updatedTree = resolveAllOverlaps(updatedTree)
      
      // Recenter parent and ancestors
      updatedTree = recenterParentsBottomUp([newNodeId], updatedTree)

      return { tree: updatedTree }
    })
  },

  /**
   * updateNodePosition
   * ------------------
   * Updates a node's position in the tree when it's dragged in React Flow.
   * Checks for overlaps and resolves them, then recenters affected parents.
   * 
   * @param {string} nodeId - ID of the node to update
   * @param {object} position - New { x, y } position
   */
  updateNodePosition: (nodeId, position) => {
    set((state) => {
      const node = state.tree[nodeId]
      if (!node) {
        console.error(`Node ${nodeId} not found`)
        return state
      }

      // Update node position
      let updatedTree = {
        ...state.tree,
        [nodeId]: {
          ...node,
          position
        }
      }

      // Check for overlaps with the dragged node
      const draggedBounds = calculateSubtreeBounds(nodeId, updatedTree)
      let hasOverlap = false

      for (const otherId in updatedTree) {
        if (otherId === nodeId) continue
        
        // Skip ancestor-descendant relationships (they naturally overlap vertically)
        if (isAncestorOrDescendant(nodeId, otherId, updatedTree)) {
          continue
        }
        
        const otherBounds = calculateSubtreeBounds(otherId, updatedTree)
        if (otherBounds && draggedBounds && checkNodesOverlap(draggedBounds, otherBounds)) {
          hasOverlap = true
          break
        }
      }

      // If overlap detected, resolve it
      if (hasOverlap) {
        updatedTree = resolveAllOverlaps(updatedTree)
      }

      // Recenter parent and ancestors of dragged node
      updatedTree = recenterParentsBottomUp([nodeId], updatedTree)

      return { tree: updatedTree }
    })
  },

  /**
   * editNodeValue
   * -------------
   * Updates a node's value and recalculates totalValue for it and all descendants.
   * The totalValue cascades down: each node's total = parent's total + own value.
   * Root node's total equals its own value (parent total is treated as 0).
   * 
   * @param {string} nodeId - ID of the node to edit
   * @param {number} newNodeValue - New value for the node
   */
  editNodeValue: (nodeId, newNodeValue) => {
    set((state) => {
      const node = state.tree[nodeId]
      if (!node) {
        console.error(`Node ${nodeId} not found`)
        return state
      }

      const updatedTree = { ...state.tree }

      // Helper function to recalculate totalValue for a node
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

      // Update the edited node's value
      updatedTree[nodeId] = {
        ...node,
        data: {
          ...node.data,
          nodeValue: newNodeValue
        }
      }

      // Recalculate total for the edited node
      recalculateTotal(nodeId)

      // Recursively update all descendants using BFS
      const queue = [...updatedTree[nodeId].childIds]
      while (queue.length > 0) {
        const childId = queue.shift()
        recalculateTotal(childId)
        queue.push(...updatedTree[childId].childIds)
      }

      return { tree: updatedTree }
    })
  },

  /**
   * deleteNode
   * ----------
   * Deletes a node and all its descendants from the tree.
   * Also removes the node from its parent's childIds array and recenters parent.
   * 
   * @param {string} nodeId - ID of the node to delete
   */
  deleteNode: (nodeId) => {
    set((state) => {
      const node = state.tree[nodeId]
      if (!node) {
        console.error(`Node ${nodeId} not found`)
        return state
      }

      const parentId = node.parentId

      // Collect all descendant IDs using BFS
      const idsToDelete = new Set([nodeId])
      const queue = [...node.childIds]
      
      while (queue.length > 0) {
        const childId = queue.shift()
        idsToDelete.add(childId)
        const child = state.tree[childId]
        if (child && child.childIds.length > 0) {
          queue.push(...child.childIds)
        }
      }

      // Create new tree without the deleted nodes
      let updatedTree = { ...state.tree }
      
      // Remove node from parent's childIds if it has a parent
      if (parentId) {
        const parent = updatedTree[parentId]
        updatedTree[parentId] = {
          ...parent,
          childIds: parent.childIds.filter(id => id !== nodeId)
        }
      }

      // Delete the node and all its descendants
      idsToDelete.forEach(id => {
        delete updatedTree[id]
      })

      // Recenter parent and ancestors if parent exists
      if (parentId && updatedTree[parentId]) {
        const remainingSiblings = updatedTree[parentId].childIds
        updatedTree = recenterParentsBottomUp(remainingSiblings, updatedTree)
      }

      return { tree: updatedTree }
    })
  },

  /**
   * resetLayout
   * -----------
   * Triggers a complete layout reset of the entire tree.
   * Exposed as a store action for manual reset button.
   */
  resetLayoutAction: () => {
    set((state) => {
      return { tree: resetLayout(state.tree) }
    })
  }
}))

