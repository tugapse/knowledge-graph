## 1. Overview & Purpose
| Component | Source File |
| :--- | :--- |
| Graph Model Definitions | [core/graph.model.ts](/core/graph.model.ts) |

This component serves as a centralized definition file for all data structures required to represent a knowledge graph within the application. It defines interfaces for nodes, links, and the overall configuration necessary to render and manage the graph visualization, including color schemes, physics parameters, and layout settings.

It acts as the foundational data contract for the graph visualization service. By defining strict types for `GraphNode`, `GraphLink`, and `GraphConfig`, it ensures consistency when data is loaded, processed, and rendered by components like the graph renderer, which relies on these structures to interpret relationships and visual properties.

## 2. Public API & Interfaces
| Entity | Type | Description |
| :--- | :--- | :--- |
| `ColorHexRgb` | Interface | Defines a color using both hexadecimal and RGB string representations. |
| `ColorRgb` | Interface | Defines a color using its red, green, and blue integer components. |
| `NodeColorMap` | Interface | Maps various entity types (module, class, function, etc.) to specific `ColorRgb` values for coloring nodes. |
| `LinkColorMap` | Interface | Maps relationship types (imports, calls, inherits) to specific `ColorRgb` values for coloring links. |
| `SymbolInfo` | Interface | Represents a single symbol entry within a file, containing metadata like name, signature, and call targets. |
| `GraphNode` | Interface | Defines the structure for a single node in the graph, including positional data, metadata, and associated symbols. |
| `GraphLink` | Interface | Defines the structure for a connection between two nodes, specifying source, target, and relation. |
| `GraphData` | Interface | Aggregates the complete set of nodes and links that constitute the graph. |
| `ClusterGroup` | Type | An intersection type extending `GraphNode` to include cluster-specific metadata like level and parent keys. |
| `GraphConfig` | Interface | Holds all global configuration parameters for the graph visualization, covering physics, camera settings, and color mappings. |

## 3. Implementation Details & Side Effects
- **Core Logic:** This file contains only type definitions and interfaces. It does not contain executable logic, state flow, or data transformation algorithms.
- **Side Effects:** None.
- **Error Handling:** None.

## 4. Dependencies & Configuration
**Environment & Configuration:**
No environment variables or external configurations required.

**Module Dependencies:**
- **Standard/External:** None.
- **Internal:** None.
