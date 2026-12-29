## 1. Overview & Purpose
| Component | Source File |
| :--- | :--- |
| GraphInspectorComponent | [/components/graph-inspector/graph-inspector.ts](/components/graph-inspector/graph-inspector.ts) |

This component serves as a detailed inspector panel for viewing information related to a selected node or cluster within the application's graph visualization. Its primary responsibility is to aggregate and present metadata, documentation, symbol definitions, and relationship details for the focused entity, allowing developers to deeply analyze its structure and context.

It functions as a specialized view controller within the application's architecture. It consumes state from [GraphStateService](/services/graph-state.service.md) to track focus, and utilizes services like [GraphHierarchyService](/services/graph-hierarchy.service.md) and [GraphStyleService](/services/graph-style.service.md) to enrich the displayed data. It integrates documentation parsing via [core/doc-sections.md](/core/doc-sections.md) and graph normalization logic from [core/graph-normalize.md](/core/graph-normalize.md).

## 2. Public API & Interfaces
| Entity | Type | Description |
| :--- | :--- | :--- |
| `GraphInspectorComponent` | Class | Manages the state and rendering logic for the component inspector panel. |
| `SymbolGroup` | Interface | Defines a grouping structure for symbols, containing a primary symbol and an array of its children. |

## 3. Implementation Details & Side Effects
- **Core Logic:** The component manages state transitions based on focused nodes or clusters. It parses raw Markdown documentation into annotated HTML using `marked` and `DomSanitizer`. Symbol trees are dynamically rebuilt based on filtering criteria (kind, query) using logic derived from `SymbolInfo` structures. Relationship filtering applies custom sorting based on predefined coupling orders (`RELATION_ORDER`).
- **Side Effects:** Interacts heavily with `localStorage` for persisting UI state (zoom level, panel width, collapsed sections, hidden relations). It also uses `HostListener` to capture keyboard and mouse events for zooming and resizing.
- **Error Handling:** Includes `try...catch` blocks around `localStorage` operations to gracefully handle storage unavailability. Markdown parsing uses a `.catch()` block to default to empty HTML on failure.

## 4. Dependencies & Configuration
**Environment & Configuration:**
- `kg.inspector.width` — Stores the user-defined width of the inspector panel in `localStorage`.
- `kg.inspector.collapsed` — Stores a list of section keys that are collapsed in `localStorage`.
- `kg.inspector.hiddenRelations` — Stores a list of relation types that should be hidden from the view in `localStorage`.
- `kg.inspector.showExternal` — A boolean flag stored in `localStorage` determining if external relations should be displayed.
- `kg.inspector.zoom` — Stores the current text zoom level in `localStorage`.

**Module Dependencies:**
- **Standard/External:** `rxjs`, `marked`
- **Internal:** [services/graph-state.service.ts](/services/graph-state.service.md), [services/graph-hierarchy.service.ts](/services/graph-hierarchy.service.md), [core/graph.config.ts](/core/graph.config.md), [core/graph.model.ts](/core/graph.model.ts), [core/doc-sections.ts](/core/doc-sections.md), [services/graph-style.service.ts](/services/graph-style.service.md), [core/graph-normalize.ts](/core/graph-normalize.ts)
