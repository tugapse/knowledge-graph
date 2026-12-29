## 1. Overview & Purpose
| Component | Source File |
| :--- | :--- |
| GraphViewportComponent | /components/graph-viewport/graph-viewport.ts |

This component is responsible for rendering and managing the interactive 3D visualization of the application's graph data using the `3d-force-graph` library. Its primary responsibility is to translate the abstract graph model (nodes and links) into a dynamic, visually rich, and physics-simulated 3D scene, allowing users to interact with the data structure.

It serves as the primary visualization layer within the application's architecture. It consumes state and style configurations from services like [GraphStateService](/services/graph-state.service.md) and [GraphStyleService](/services/graph-style.service.md), and utilizes [GraphHierarchyService](/services/graph-hierarchy.service.md) to determine visual properties like coloring and clustering. It also hosts sub-components like [GraphHudComponent](/components/graph-viewport/graph-hud/graph-hud.md) and [GraphStylePanelComponent](/components/graph-viewport/graph-style-panel/graph-style-panel.md) for UI integration.

## 2. Public API & Interfaces
| Entity | Type | Description |
| :--- | :--- | :--- |
| `resetCamera()` | Method | Resets the camera position of the 3D graph instance to a default view. |
| `getScreenCoords(x: number, y: number, z: number)` | Method | Calculates the 2D screen coordinates corresponding to a given 3D world coordinate. |

## 3. Implementation Details & Side Effects
- **Core Logic:** The component initializes the `ForceGraph3D` instance in `ngOnInit`, running physics simulations and rendering based on state streams. It manages visual transitions (fades) for nodes and links using `requestAnimationFrame` to smoothly transition between different visual states (e.g., selection, highlighting) defined by the application state. Physics settings (like cluster gravity or DAG mode) are dynamically applied based on the current `GraphStyleConfig`.
- **Side Effects:** Interacts heavily with the DOM via `@ViewChild` to access the canvas element. It uses `requestAnimationFrame` for rendering updates and relies on Angular's `NgZone` to manage interactions between the rendering loop (outside Angular zone) and state updates (inside Angular zone).
- **Error Handling:** The component handles the destruction of the graph instance in `ngOnDestroy` by calling its internal destructor (`this.graphInstance._destructor?.()`) and cancels any active animation frames.

## 4. Dependencies & Configuration
**Environment & Configuration:**
- No environment variables or external configurations required.

**Module Dependencies:**
- **Standard/External:** `rxjs`, `3d-force-graph`, `@angular/core`
- **Internal:** [GraphStateService](/services/graph-state.service.md), [GraphHierarchyService](/services/graph-hierarchy.service.md), [GraphStyleService](/services/graph-style.service.md), [GraphNode](/core/graph.model.md), [GraphLink](/core/graph.model.md), [GraphHudComponent](/components/graph-viewport/graph-hud/graph-hud.md), [GraphStylePanelComponent](/components/graph-viewport/graph-style-panel/graph-style-panel.md)
