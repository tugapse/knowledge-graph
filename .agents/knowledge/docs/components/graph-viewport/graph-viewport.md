## 1. Overview & Purpose
| Component | Source File |
| :--- | :--- |
| GraphViewportComponent | /components/graph-viewport/graph-viewport.ts |

This component is responsible for rendering the interactive, physics-simulated graph visualization within the application. It encapsulates the logic for initializing and managing the `3d-force-graph` instance, handling node and link rendering based on complex styling rules, and managing the visual transitions (fades) when the graph state changes. Its primary responsibility is to provide a dynamic, visually rich representation of the underlying graph data.

It functions as the primary visualization layer within the application architecture. It consumes state and styling information from services like [GraphStateService](/services/graph-state.service.md) and [GraphStyleService](/services/graph-style.service.md), and utilizes structural data from [GraphHierarchyService](/services/graph-hierarchy.service.md) to determine visual properties. It also hosts child components like [GraphHudComponent](/components/graph-viewport/graph-hud/graph-hud.md) and [GraphStylePanelComponent](/components/graph-viewport/graph-style-panel/graph-style-panel.md).

## 2. Public API & Interfaces
| Entity | Type | Description |
| :--- | :--- | :--- |
| `resetCamera()` | Method | Resets the 3D camera position to a predefined default view. |
| `getScreenCoords(x: number, y: number, z: number)` | Method | Converts 3D world coordinates to 2D screen coordinates using the current graph instance. |

## 3. Implementation Details & Side Effects
- **Core Logic:** The component initializes the `ForceGraph3D` instance in `ngOnInit`, running physics simulations and binding various visual properties (node color, link width, etc.) to reactive streams from the state and style services. Visual updates are managed via a fading mechanism (`retargetFades` and `fadeStep`) which smoothly transitions nodes and links between their current and target visual states over a fixed duration (`FADE_MS`). Physics forces, including custom `clusterSpacingForce`, are dynamically applied based on the current configuration from `GraphStyleConfig`.
- **Side Effects:** Interacts heavily with the DOM via `ElementRef` to host the canvas and uses `requestAnimationFrame` for rendering updates. It manipulates the internal state of the `graphInstance` (a third-party library object) and interacts with the browser's `window` object for DOM queries (e.g., in `offsetForInspector`).
- **Error Handling:** The component handles the destruction of the graph instance in `ngOnDestroy` by calling its internal destructor. It uses `NgZone` to ensure that DOM manipulation and animation loops run outside of Angular's change detection cycle where appropriate.

## 4. Dependencies & Configuration
**Environment & Configuration:**
- No environment variables or external configurations required.

**Module Dependencies:**
- **Standard/External:** `3d-force-graph`, `rxjs`
- **Internal:** [GraphStateService](/services/graph-state.service.md), [GraphHierarchyService](/services/graph-hierarchy.service.md), [GraphStyleService](/services/graph-style.service.md), [GraphNode](/core/graph.model.md), [GraphLink](/core/graph.model.md), [GraphHudComponent](/components/graph-viewport/graph-hud/graph-hud.md), [GraphStylePanelComponent](/components/graph-viewport/graph-style-panel/graph-style-panel.md)
