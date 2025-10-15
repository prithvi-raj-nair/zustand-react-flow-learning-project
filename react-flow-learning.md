# React flow learning requirement

I am trying to learn how to use react flow library in my app. There is some specific functionality that I want to build but lets start with the very basics of using the library. So i won’t talk about my app too much but in general some requirements as part of that.

## Current context

- I understand basics of react and zustand
    - Components
    - Properties
    - State
    - Most of the common react hooks (approximately 7-8 different types)
    - Zustand basics

## What I want to do with react flow

I want to be able to build a UI with some of the following features 

- Canvas that holds a tree of nodes
- Each node is a custom react component
- Node has some data and functionality
- Nodes are connected to each other with edges and the connection is used for some data aggregation across nodes
- Nodes are auto arranged to avoid overlapping when new nodes are created
- Nodes in the canvas are also connected to another linear view with same data
- Custom styling of canvas

## Basic project to learn how to use react flow

Here is a description of the basic project I want to build to learn how to use the library

### Phase 1 - basic canvas and custom nodes

- Set up a basic canvas
- create a custom node component that displays 2 numbers
    - Node value
    - Total value
- The custom component also has 3 action buttons
    - Add child
    - edit or change node value
    - X or delete node
- The node must have click and drag to move functionality
- For phase 1 the buttons do not need to work. It is only for visual representation
- This phase is complete when I have a start page which has a canvas with one node created on it with “node value” 5 and “total value” 5

### Phase 2 - Add child button and connecting child to parent with edges

Add child button works like this 

- When user clicks on that button, ask for node value in a pop up modal
- With the value entered by user, create a new child node which is connected to the parent using an edge

- The edge must go from bottom of parent node to top of child node
- use smoothstep edge type
- Ignore total value for this phase

### Phase 3 - total value calculation and edit value

- Now add functionality to dynamically calculate the total value field
- When new node is created
    - the total value for new node is the total value of parent + new value for child
- When user clicks edit value button for a node, a model/pop up should appear to ask for new value (with a confirmation and close button)
- When a value of a node is edited, total value of all it's child nodes are updated as well

### Phase 4 - Remove node 

- Implement functionality for removing a node using X button
- Removing a node also removes all its children and the entire sub tree

### Phase 5 - auto re-arrange of nodes on add and delete

- The nodes must be re-arranged such that they don’t overlap
- The re-arraching should be on a need basis only.
- By default a new node should be created in any space that is available below the parent with some range of padding if within that range a spot is available within a certain width range without overlapping with any other node
    - There should be a min and max vertical padding between parent and child and max horizontal distance from parent for such creation
- if this space is not available, then we have to move near by nodes to create that spcae. This will probably involve some form of recursion since moving one node means it might overlap with some other node.