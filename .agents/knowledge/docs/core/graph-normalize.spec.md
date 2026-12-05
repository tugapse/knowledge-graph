## 1. Overview & Purpose
| Component | Source File |
| :--- | :--- |
| **Graph Normalization Tests** | [core/graph-normalize.spec.ts](/core/graph-normalize.spec.ts) |

This component serves as a comprehensive test suite for the graph processing utilities within the repository. Its primary responsibility is to validate the correctness of functions like `normalizeGraphData`, `countConnections`, and `createNodeResolver`, ensuring that the graph structure accurately reflects relationships between code components.

It acts as a critical validation layer within the application architecture, specifically testing the data transformation and relationship mapping services. It verifies how placeholder nodes are merged, how documentation links are inferred, and how connections are counted across various modules like [core/graph-normalize.spec.ts](/core/graph-normalize.spec.ts) and [core/graph-normalize.ts](/core/graph-normalize.ts).

## 2. Public API & Interfaces
This file contains no public exports.

## 3. Implementation Details & Side Effects
- **Core Logic:** The file defines several test suites using `vitest`. It utilizes a `fixture` function to generate a standardized `GraphData` object containing nodes and links. The tests then execute and assert the expected behavior of `normalizeGraphData` (merging duplicates, inferring documentation links), `countConnections` (counting bidirectional links), and `createNodeResolver` (resolving nodes by various criteria).
- **Side Effects:** None. The code is purely for unit testing and does not interact with the filesystem, network, or external state.
- **Error Handling:** None. The tests assert expected outcomes rather than handling runtime errors within the tested functions.

## 4. Dependencies & Configuration
**Environment & Configuration:**
No environment variables or external configurations required.

**Module Dependencies:**
- **Standard/External:** `vitest`
- **Internal:** [core/graph-normalize.ts](/core/graph-normalize.ts), [core/graph.model.ts](/core/graph.model.ts)
