## 1. Overview & Purpose
| Component | Source File |
| :--- | :--- |
| GraphStateService | [services/graph-state.service.ts](/services/graph-state.service.ts) |

This component serves as the central state management service for the application's graph visualization. Its primary responsibility is to hold, manage, and expose observable streams for all critical graph data, including the overall graph structure, identified clusters, and the currently focused elements (nodes or clusters). It encapsulates the logic required to update the visualization state based on user interactions like node selection or cluster focusing.

It functions as a core service layer, acting as a centralized data store and state broadcaster for the UI components. It interacts heavily with the data structures defined in [core/graph.model.md] to maintain consistency across the application's view of the graph.

## 2. Public API & Interfaces
| Entity | Type | Description |
| :--- | :--- | :--- |
| `NeighborRelation` | Interface | Defines the structure for a relationship between two nodes, including directionality and inferred status. |
| `GraphStateService` | Class | Manages the state of the graph visualization, providing observables for data access and methods to manipulate the state. |
| `graphData` | Getter | Returns the current `GraphData` object held by the service. |
| `clusterGroups` | Getter | Returns the current map of cluster groups. |
| `setGraphData(data: GraphData)` | Method | Updates the service's internal state with new graph data. |
| `setClusterGroups(groups: Record<string, ClusterGroup>)` | Method | Updates the service's internal state with a new set of cluster groups. |
| `setSelectionIntensity(val: number)` | Method | Sets the intensity level of the current selection state. |
| `setSearchMatchingNodes(nodes: Set<string>)` | Method | Updates the set of nodes that match a specific search query. |
| `triggerCameraMove(...)` | Method | Initiates a camera movement animation towards a specified target position. |
| `selectNode(node: GraphNode | null, symbol: string | null = null)` | Method | Selects a specific node, updating highlights, neighbors, and triggering a camera move to focus on it. |
| `selectCluster(clusterName: string, badgeYOffset: Record<number, number>, baseDistance: Record<number, number>, distanceScale: number)` | Method | Selects a cluster, updating the focused cluster state and triggering a camera move to frame the cluster. |
| `setSearchResults(matches: GraphNode[])` | Method | Sets the results of a search operation, updating the matching node set. |
| `clearSelection()` | Method | Resets all focused states, highlights, and selection intensity to default values. |
| `goBack()` | Method | Placeholder method intended for navigation history management. |

## 3. Implementation Details & Side Effects
- **Core Logic:** The service utilizes RxJS `BehaviorSubject` instances to maintain and broadcast the current state of various graph properties (data, focus, highlights). The `selectNode` method contains complex logic to calculate node highlights, semi-highlights, root cluster members, and active neighbors by iterating over all links in the graph data. The `selectCluster` method calculates the centroid of the cluster nodes to determine the camera target.
- **Side Effects:** The service triggers camera movement via `triggerCameraMove`, which implies interaction with a rendering or visualization subsystem. It does not explicitly read/write to the filesystem or network, but it mutates its internal state subjects.
- **Error Handling:** The `selectNode` method checks if `data` is present before iterating over links. The `selectCluster` method checks if the cluster group exists and is not empty before proceeding.

## 4. Dependencies & Configuration
**Environment & Configuration:**
No environment variables or external configurations required.

**Module Dependencies:**
- **Standard/External:** `rxjs`
- **Internal:** [core/graph.model.md](/core/graph.model.md)
