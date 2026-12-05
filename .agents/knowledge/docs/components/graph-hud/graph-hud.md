## 1. Overview & Purpose
| Component | Source File |
| :--- | :--- |
| GraphHudComponent | /components/graph-hud/graph-hud.ts |

This component is responsible for rendering the Heads-Up Display (HUD) elements overlaid onto the knowledge graph visualization. Its primary responsibility is to project contextual information—such as cluster badges and node pills—onto the 2D screen space based on the 3D positions of graph entities. It manages the visual state derived from user interactions, focusing on highlighting relevant clusters or nodes.

It functions as a presentation layer component within the application architecture. It consumes state data from [GraphStateService](/services/graph-state.service.md) and styling information from [GraphStyleService](/services/graph-style.service.md) to determine the appearance and placement of its visual projections. It integrates with the [GraphViewportComponent](/components/graph-hud/graph-viewport/graph-viewport.md) to translate 3D coordinates into screen coordinates.

## 2. Public API & Interfaces
| Entity | Type | Description |
| :--- | :--- | :--- |
| `GraphHudComponent` | Class | Manages the HUD display, subscribing to graph state changes and running a continuous projection loop. |
| `displayTitle` | Getter | Returns the component's title, falling back to `DEFAULT_HUD_TITLE` if no title is provided. |
| `switchTab(tabId: string)` | Method | Changes the active tab within the HUD panel and triggers a change detection check. |
| `toggleInspectorPanel()` | Method | Toggles the visibility state of the inspector panel and triggers a change detection check. |
| `onSearchInput(event: Event)` | Method | Processes user input from a search field, filtering the graph nodes and updating the search matching set in the state service. |
| `resetCamera()` | Method | Calls the `resetCamera()` method on the provided `viewport` component. |
| `goBackInspectorSelection()` | Method | Clears the currently selected node in the graph state. |
| `onClusterClick(clusterName: string, event: MouseEvent)` | Method | Handles clicks on cluster elements, triggering a state change to focus on that cluster. |
| `onNodeClick(nodeId: string, event: MouseEvent)` | Method | Handles clicks on individual nodes, triggering a state change to select that node. |

## 3. Implementation Details & Side Effects
- **Core Logic:** The component maintains a continuous rendering loop (`startProjectionLoop`) using `requestAnimationFrame` running outside of Angular's zone. This loop calls `updateProjections`, which calculates the screen positions for badges and pills. Badge visibility and opacity are determined based on the focused node or focused cluster, while pill visibility is based on active highlighting sets (search matches or highlighted nodes).
- **Side Effects:** Interacts with the network/external state via `GraphStateService` and `GraphStyleService`. It uses `requestAnimationFrame` for continuous rendering updates. It mutates internal state variables (`visibleBadges`, `visiblePills`, etc.) and calls `cdr.detectChanges()` to update the view.
- **Error Handling:** The projection logic includes checks (`if (!this.viewport) return;`) to prevent errors if the viewport dependency is not yet available.

## 4. Dependencies & Configuration
**Environment & Configuration:**
- No environment variables or external configurations required.

**Module Dependencies:**
- **Standard/External:** `rxjs`
- **Internal:** [GraphStateService](/services/graph-state.service.md), [GraphStyleService](/services/graph-style.service.md), [GraphViewportComponent](/components/graph-hud/graph-viewport/graph-viewport.md), [GraphSearchComponent](/components/graph-hud/graph-search/graph-search.md), [core/graph.config.md](/core/graph.config.md), [core/graph.model.md](/core/graph.model.md)
