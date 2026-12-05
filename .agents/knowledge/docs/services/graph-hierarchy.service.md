## 1. Overview & Purpose
| Component | Source File |
| :--- | :--- |
| GraphHierarchyService | /services/graph-hierarchy.service.ts |

This component is responsible for analyzing a collection of `GraphNode` objects to determine a hierarchical structure, which is then used to build visual cluster groups for graph visualization. Its primary responsibility involves parsing complex node identifiers to derive meaningful levels, stripping redundant root structures, and iteratively collapsing paths to create a clean, layered hierarchy.

It functions as a core service within the application's visualization pipeline. It consumes `GraphNode` objects and, in collaboration with [GraphStyleService](/services/graph-style.service.md), calculates the geometric positioning and visual properties for these nodes and their associated clusters.

## 2. Public API & Interfaces
| Entity | Type | Description |
| :--- | :--- | :--- |
| `parseNodeLevels(node: GraphNode | null): string[]` | Function | Parses a raw node ID to determine its structural levels within the project hierarchy. Returns an array of level names. |
| `buildClusterGroups(nodes: GraphNode[]): Record<string, ClusterGroup>` | Function | Processes an array of nodes, calculates their hierarchy, strips shared roots, and returns a map of cluster groups keyed by their path. |
| `getNodeBaseColor(node: GraphNode): ColorRgb` | Function | Determines the base color for a given node based on its assigned group (e.g., 'module', 'service'). |
| `getLinkBaseColor(link: GraphLink): ColorRgb` | Function | Determines the base color for a given link based on its relation type (e.g., 'imports', 'calls'). |
| `getLevelColor(node: GraphNode): ColorHexRgb` | Function | Determines the color for a node based on the total number of levels it possesses. |

## 3. Implementation Details & Side Effects
- **Core Logic:** The `buildClusterGroups` method first uses `parseNodeLevels` to assign temporary levels to all nodes. It then employs `stripSharedRoot` to eliminate unnecessary common prefixes across all nodes. A subsequent iterative collapsing loop reduces the hierarchy based on path uniqueness. Finally, it iterates over the processed nodes to populate `clusterGroups` and a separate `hierarchy` object, which is then used by `calculateClusterCenters` to position the clusters geometrically.
- **Side Effects:** The `calculateClusterCenters` method interacts with the state managed by [GraphStyleService](/services/graph-style.service.md) to check if physics simulation is enabled (`this.style.style.dag.enabled`). It mutates the `_tempLevels` and `_levels` properties on the input `GraphNode` objects.
- **Error Handling:** The `parseNodeLevels` function handles null or empty node IDs by returning default level arrays (`['CORE']` or `['EXTERNAL']`). The `stripSharedRoot` method uses a `while` loop condition to safely iterate until no more shared roots can be stripped.

## 4. Dependencies & Configuration
**Environment & Configuration:**
No environment variables or external configurations required.

**Module Dependencies:**
- **Standard/External:** `@angular/core`
- **Internal:** [core/graph.model.ts](/core/graph.model.md), [services/graph-style.service.ts](/services/graph-style.service.ts)
