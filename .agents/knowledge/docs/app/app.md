## 1. Overview & Purpose
| Component | Source File |
| :--- | :--- |
| AppComponent | /app/app.ts |

This component serves as the root application container, responsible for initializing the entire graph visualization environment. Its primary responsibility is orchestrating the loading of configuration, fetching the core graph data, and setting up the initial state for rendering. It manages the lifecycle hooks necessary to ensure all dependent services and components are correctly initialized before the UI is presented.

Architecturally, `AppComponent` acts as the primary controller layer for the application. It consumes data and state management from services like [GraphStateService](/services/graph-state.service.md) and [GraphHierarchyService](/services/graph-hierarchy.service.md), and it utilizes specialized presentation components such as [GraphViewportComponent](/components/graph-viewport/graph-viewport.md) and [GraphInspectorComponent](/components/graph-inspector/graph-inspector.md). It drives the data flow from external sources into the internal state model.

## 2. Public API & Interfaces
| Entity | Type | Description |
| :--- | :--- | :--- |
| `AppComponent` | Class | The main application component, implementing `OnInit`. Manages graph data loading and state initialization. |
| `onResetCamera()` | Method | Triggers a camera movement reset within the application state, using predefined coordinates. |

## 3. Implementation Details & Side Effects
- **Core Logic:** The component executes a two-stage data loading process. First, it attempts to fetch configuration from `config.json` to apply file defaults via [GraphStyleService](/services/graph-style.service.md). If successful, it proceeds to load the primary data from `data.json`; otherwise, it falls back to an API endpoint (`api/data`). Upon successful data retrieval, it normalizes the data using [core/graph-normalize.ts](/core/graph-normalize.md), calculates cluster groups via [GraphHierarchyService](/services/graph-hierarchy.service.md), and updates the central state via [GraphStateService](/services/graph-state.service.md).
- **Side Effects:** Interacts with the network via `HttpClient` to fetch `config.json`, `data.json`, and `api/data`. It mutates external state managed by `GraphStateService`.
- **Error Handling:** If fetching `config.json` fails, it defaults to using built-in styles. If fetching `data.json` fails, it attempts a fallback fetch from `api/data`. If the fallback also fails, it logs the error to the console.

## 4. Dependencies & Configuration
**Environment & Configuration:**
- None

**Module Dependencies:**
- **Standard/External:** `@angular/core`, `@angular/common/http`, `rxjs`
- **Internal:** [GraphData](/core/graph.model.md), [GraphViewportComponent](/components/graph-viewport/graph-viewport.md), [GraphInspectorComponent](/components/graph-inspector/graph-inspector.md), [GraphHierarchyService](/services/graph-hierarchy.service.md), [GraphStateService](/services/graph-state.service.md), [GraphStyleService](/services/graph-style.service.md), [core/graph-normalize.ts](/core/graph-normalize.md)
