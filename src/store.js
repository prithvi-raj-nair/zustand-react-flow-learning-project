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
   * Creates a new child node under the specified parent.
   * Calculates position based on parent position and number of existing children.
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
      
      // Calculate position: offset horizontally based on sibling count, down vertically
      const childPosition = {
        x: parent.position.x + (parent.childIds.length * 250),
        y: parent.position.y + 150
      }

      return {
        tree: {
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
      }
    })
  },

  /**
   * updateNodePosition
   * ------------------
   * Updates a node's position in the tree when it's dragged in React Flow.
   * This keeps the tree in sync with visual changes.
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

      return {
        tree: {
          ...state.tree,
          [nodeId]: {
            ...node,
            position
          }
        }
      }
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
   * Also removes the node from its parent's childIds array.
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
      const updatedTree = { ...state.tree }
      
      // Remove node from parent's childIds if it has a parent
      if (node.parentId) {
        const parent = updatedTree[node.parentId]
        updatedTree[node.parentId] = {
          ...parent,
          childIds: parent.childIds.filter(id => id !== nodeId)
        }
      }

      // Delete the node and all its descendants
      idsToDelete.forEach(id => {
        delete updatedTree[id]
      })

      return { tree: updatedTree }
    })
  }
}))

