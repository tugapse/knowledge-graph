## 1. Overview & Purpose
| Component | Source File |
| :--- | :--- |
| GraphHudComponent | /components/graph-hud/graph-hud.ts |

This component is responsible for rendering the Heads-Up Display (HUD) elements associated with the knowledge graph visualization, specifically displaying badges and descriptive pills above graph nodes. It manages the projection of these UI elements onto the 2D screen space based on the 3D positions of the graph entities. It solves the problem of providing contextual, summarized information about the graph structure (like cluster sizes or node importance) directly overlaid on the visualization canvas.

It functions as a presentation layer component within the application architecture. It consumes state data from [GraphStateService](/services/graph-state.service.md) and styling information from [GraphStyleService](/services/graph-style.service.md) to determine the visibility, position, and appearance of the badges and pills. It interacts heavily with the viewport component to translate 3D coordinates into screen coordinates.

## 2. Public API & Interfaces
| Entity | Type | Description |
| :--- | :--- | :--- |
| `GraphHudComponent` | Class | Manages the rendering and state synchronization for the graph HUD. |
| `displayTitle` | Getter | Returns the component's title, defaulting to 'KNOWLEDGE GRAPH // EXPLORER' if none is provided. |
| `switchTab(tabId: string): void` | Method | Changes the active tab within the inspector panel and triggers a change detection cycle. |
| `toggleInspectorPanel(): void` | Method | Toggles the collapsed state of the inspector panel and triggers a change detection cycle. |
| `onSearchInput(event: Event): void` | Method | Processes user input from a search field, filtering the graph nodes and updating the search matching set in the state service. |
| `resetCamera(): void` | Method | Instructs the bound `GraphViewportComponent` to reset its camera view. |
| `goBackInspectorSelection(): void` | Method | Clears the currently selected node in the graph state. |

## 3. Implementation Details & Side Effects
- **Core Logic:** The component maintains two primary projection loops: one for rendering badges and one for rendering pills. The badge projection iterates over all cluster groups, calculating the average 3D position for each cluster and projecting it onto the screen, adjusting opacity based on the focus state (active, child, faded). The pill projection determines which nodes should be labeled based on selection intensity or search results, using a complex ranking algorithm (`rankPills`) to prioritize labels based on depth and degree before projecting them.
- **Side Effects:** Interacts with the network/external state via the `GraphStateService` to subscribe to graph data changes. It uses `requestAnimationFrame` within `ngZone.runOutsideAngular` to perform continuous, high-frequency rendering updates for projections, which involves calling `this.viewport.getScreenCoords()`. It mutates internal state (`visibleBadges`, `visiblePills`) and triggers Angular change detection via `cdr.detectChanges()`.
- **Error Handling:** The projection logic includes checks to ensure necessary components (like `this.viewport`) are available before attempting coordinate calculations. The `rankPills` method handles missing degree data by defaulting to 0.

## 4. Dependencies & Configuration
**Environment & Configuration:**
- No environment variables or external configurations required.

**Module Dependencies:**
- **Standard/External:** `rxjs`, `@angular/core`
- **Internal:** [GraphStateService](/services/graph-state.service.md), [GraphStyleService](/services/graph-style.service.md), [GraphViewportComponent](/components/graph-hud/graph-viewport/graph-viewport.md), [GraphSearchComponent](/components/graph-hud/graph-search/graph-search.md), [core/graph.config.md](/core/graph.config.md), [core/graph.model.md](/core/graph.model.md)
