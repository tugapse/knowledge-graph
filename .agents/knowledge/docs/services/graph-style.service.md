## 1. Overview & Purpose
| Component | Source File |
| :--- | :--- |
| GraphStyleService | /services/graph-style.service.ts |

This component is responsible for managing and persisting all user-tunable aesthetic and structural configurations for a graph visualization. It encapsulates settings related to node appearance, link styling, scene background, physics parameters, and layout scaling. Its primary responsibility is to provide a reactive stream of the current configuration, allowing the visualization to update dynamically based on user input or external configuration changes.

This service acts as the central configuration controller for the visualization layer. It loads initial settings from `localStorage`, merges them with application defaults (sourced from `../core/default-style.json`), and manages updates via its `style$` observable. It interacts heavily with the application state, ensuring that user customizations persist across sessions while respecting base defaults defined in [core/graph.model.md].

## 2. Public API & Interfaces
| Entity | Type | Description |
| :--- | :--- | :--- |
| `GraphStyleConfig` | Interface | Defines the complete structure for graph styling, including UI, scene, node colors, link properties, and physics settings. |
| `NodeTypeKey` | Type | Enumerates the possible types of nodes in the graph ('module', 'class', 'function', etc.). |
| `LinkTypeKey` | Type | Enumerates the possible types of links between nodes ('imports', 'calls', 'inherits', etc.). |
| `GraphStyleService` | Class | Manages the lifecycle, loading, updating, and exposing of the graph styling configuration. |
| `style$` | Observable | A read-only observable stream providing the current `GraphStyleConfig`. |
| `style` | Property | Synchronous getter returning the current `GraphStyleConfig`. |
| `update(next: GraphStyleConfig)` | Method | Replaces the current configuration with `next`, triggers a resolution, and saves the new state. |
| `reset()` | Method | Clears all stored style configurations from `localStorage` and reverts to the built-in defaults. |
| `applyFileDefaults(patch: unknown)` | Method | Merges configuration provided by a server-side config file (`patch`) over the current defaults, preserving user customizations. |
| `nodeColor(type: NodeTypeKey)` | Method | Retrieves the resolved RGB color for a specific node type. |
| `linkColor(type: LinkTypeKey)` | Method | Retrieves the resolved RGB color for a specific link type. |
| `levelColor(level: number)` | Method | Retrieves the resolved color (hex and RGB) for a given numerical level. |

## 3. Implementation Details & Side Effects
- **Core Logic:** The service maintains two primary configuration sources: the hardcoded `defaults` and the user-persisted state held in `styleSub`. The `mergeDeep` utility is used to combine these sources, ensuring that user modifications override defaults. The `resolve` method is crucial, as it translates the stored hexadecimal color strings into resolved RGB values and applies CSS variables to the document root (`document.documentElement.style.setProperty`).
- **Side Effects:** The code interacts with `localStorage` for persistence (reading on initialization via `load()` and writing on every `update()` via `save()`). It also directly manipulates the global `document.documentElement.style` during the `resolve` process.
- **Error Handling:** The `load()` and `save()` methods utilize `try...catch` blocks to gracefully handle scenarios where `localStorage` might be unavailable or inaccessible, ensuring the application continues to function with defaults if persistence fails.

## 4. Dependencies & Configuration
**Environment & Configuration:**
- No environment variables or external configurations required.

**Module Dependencies:**
- **Standard/External:** `rxjs`
- **Internal:** [core/graph.model.md]
