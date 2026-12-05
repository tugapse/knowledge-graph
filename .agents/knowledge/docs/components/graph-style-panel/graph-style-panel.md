## 1. Overview & Purpose
| Component | Source File |
| :--- | :--- |
| GraphStylePanelComponent | [/components/graph-style-panel/graph-style-panel.ts](/components/graph-style-panel/graph-style-panel.ts) |

This component is responsible for providing a comprehensive, interactive user interface panel that allows users to configure the visual styling and physical layout parameters of a graph visualization. It encapsulates all the configuration options, including node colors, link opacities, physics forces, and label sizes, presenting them in a structured, categorized manner.

It functions as a primary configuration controller within the application architecture. It manages a local draft of the graph style configuration, which is synchronized with the persistent state managed by [GraphStyleService](/services/graph-style.service.md). This separation allows for live editing and previewing of changes before committing them to the global state.

## 2. Public API & Interfaces
| Entity | Type | Description |
| :--- | :--- | :--- |
| `GraphStylePanelComponent` | Class | Manages the state and presentation of graph styling options. |
| `toggle()` | Method | Toggles the visibility of the panel and reloads the draft configuration if opening. |
| `toggleSection(id: string)` | Method | Adds or removes a specific section ID from the set of currently open sections. |
| `get(path: Path)` | Method | Retrieves a value from the current draft configuration using a path array. |
| `set(path: Path, value: unknown)` | Method | Sets a value in the draft configuration using a path array and triggers a commit. |
| `commit()` | Method | Pushes the current draft configuration to the [GraphStyleService](/services/graph-style.service.md), applying changes live and persisting them. |
| `resetAll()` | Method | Resets the entire configuration draft to the service's default state and updates the local draft. |
| `resetSection(section: Section)` | Method | Resets all configurable items within a specified section back to their default values defined in the service. |
| `fmt(value: number, step: number)` | Method | Formats a numeric value into a string, handling decimal precision based on the provided step size. |
| `trackSection(_: number, s: Section)` | Method | Returns the unique ID of a section for tracking purposes. |

## 3. Implementation Details & Side Effects
- **Core Logic:** The component maintains a `draft` copy of the configuration provided by `GraphStyleService`. It uses path arrays (`Path`) to navigate and modify nested configuration objects. Changes made via `set()` immediately trigger `commit()`, which updates the service and persists the state. The `resetSection` method iterates over defined configuration items in a section and overwrites the draft values with defaults retrieved from the service.
- **Side Effects:** Interacts with the network/storage implicitly via `GraphStyleService.update()` and `GraphStyleService.reset()`, which handles persistence (e.g., `localStorage`). It mutates the internal `draft` state.
- **Error Handling:** The `get` and `set` methods use optional chaining (`obj?.[k]`) during path traversal to prevent runtime errors if an intermediate path segment is missing.

## 4. Dependencies & Configuration
**Environment & Configuration:**
No environment variables or external configurations required.

**Module Dependencies:**
- **Standard/External:** `@angular/core`, `@angular/common`, `@angular/forms`
- **Internal:** [GraphStyleService](/services/graph-style.service.md)
