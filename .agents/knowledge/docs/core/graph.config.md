## 1. Overview & Purpose
| Component | Source File |
| :--- | :--- |
| **DEFAULT_GRAPH_CONFIG** | [core/graph.config.ts](/core/graph.config.ts) |

This component defines the default configuration structure specifically for camera settings within a graph visualization context. It serves as a baseline set of parameters, including offsets and distances, that can be used when no user-specific configuration is provided.

This configuration object is intended to be loaded by the application to establish initial visualization parameters. It acts as a default state provider, which is then superseded by user-defined settings loaded from external project configuration files, as referenced by the documentation comment.

## 2. Public API & Interfaces
| Entity | Type | Description |
| :--- | :--- | :--- |
| `DEFAULT_GRAPH_CONFIG` | Constant | An object containing default camera settings for graph visualization, including badge Y offsets and base distances for different cluster sizes. |

## 3. Implementation Details & Side Effects
- **Core Logic:** The component exports a constant object, `DEFAULT_GRAPH_CONFIG`, which is a partial type of `GraphConfig` (specifically containing only the `camera` property). This object hardcodes specific numerical values for camera positioning and scaling based on cluster index (1 through 10).
- **Side Effects:** None.
- **Error Handling:** None.

## 4. Dependencies & Configuration
**Environment & Configuration:**
No environment variables or external configurations required.

**Module Dependencies:**
- **Standard/External:** None.
- **Internal:** [core/graph.model.md](/core/graph.model.md)
