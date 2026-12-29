## 1. Overview & Purpose
| Component | Source File |
| :--- | :--- |
| GraphStylePanelComponent | /components/graph-style-panel/graph-style-panel.ts |

This component is responsible for providing a comprehensive, interactive user interface panel that allows developers to configure the visual styling and layout parameters of a graph visualization. It encapsulates all the predefined configuration options—such as node colors, link opacities, physics forces, and label sizes—into a structured, editable form.

It functions as a primary configuration service layer within the application architecture. It manages a local draft of the graph style configuration, which is synchronized with the central state managed by [GraphStyleService](/services/graph-style.service.md). This allows for live editing and persistence of user preferences without directly manipulating the application's core data structures until the user commits changes.

## 2. Public API & Interfaces
| Entity | Type | Description |
| :--- | :--- | :--- |
| `GraphStylePanelComponent` | Class | Manages the state and UI for graph style configuration. |
| `toggle()` | Method | Toggles the visibility of the panel and refreshes the internal draft if opening. |
| `toggleSection(id: string)` | Method | Adds or removes a specified section ID from the set of currently open sections. |
| `get(path: Path)` | Method | Retrieves a configuration value from the current draft using a path array. |
| `set(path: Path, value: unknown)` | Method | Sets a configuration value in the draft using a path array and triggers a commit. |
| `commit()` | Method | Pushes the current draft configuration to the [GraphStyleService](/services/graph-style.service.md) and persists it. |
| `resetAll()` | Method | Resets the entire configuration draft to the service's default state. |
| `resetSection(section: Section)` | Method | Resets all parameters within a specific section back to their default values defined in the service. |
| `fmt(value: number, step: number)` | Method | Formats a numeric value to a string, intelligently handling decimal precision based on the provided step. |
| `trackSection(_: number, s: Section)` | Method | Returns the unique ID of a section for tracking purposes. |

## 3. Implementation Details & Side Effects
- **Core Logic:** The component initializes with a deep clone of the current style from the injected `GraphStyleService`. It maintains a `draft` object which mirrors the configuration structure. Methods like `get` and `set` use path reduction to navigate and modify nested configuration objects. The `resetSection` method iterates over defined paths within a section and overwrites the draft values with corresponding defaults from the service.
- **Side Effects:** The component interacts with the network/storage indirectly via the `GraphStyleService` when calling `commit()` (which updates the service state and persists to `localStorage`) and `resetAll()`/`resetSection()`.
- **Error Handling:** The `get` and `set` methods use optional chaining (`obj?.[k]`) during path traversal to prevent runtime errors if an expected key in the configuration path is missing.

## 4. Dependencies & Configuration
**Environment & Configuration:**
No environment variables or external configurations required.

**Module Dependencies:**
- **Standard/External:** `@angular/core`, `@angular/common`, `@angular/forms`
- **Internal:** [GraphStyleService](/services/graph-style.service.md)
