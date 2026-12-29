## 1. Overview & Purpose
| Component | Source File |
| :--- | :--- |
| Graph Model Definitions | /core/graph.model.ts |

This component defines the complete set of TypeScript interfaces and types necessary to structure and configure a graph visualization system. It establishes the data contracts for nodes, links, the overall graph structure, and the complex configuration parameters required to drive the visualization engine.

This file serves as the central data model layer for the application. It provides the foundational types that components like the graph rendering service or data loading utilities (such as those potentially found in [core/graph.model.md](/core/graph.model.md)) must adhere to when manipulating graph data.

## 2. Public API & Interfaces
| Entity | Type | Description |
| :--- | :--- | :--- |
| `ColorHexRgb` | Interface | Defines a color using both hexadecimal string and RGB string representations. |
| `ColorRgb` | Interface | Defines a color using discrete Red, Green, and Blue integer components. |
| `NodeColorMap` | Interface | Maps various entity types (module, class, function, etc.) to specific `ColorRgb` values for coloring nodes. |
| `LinkColorMap` | Interface | Maps various relationship types (imports, calls, inherits) to specific `ColorRgb` values for coloring links. |
| `SymbolInfo` | Interface | Represents a single symbol entry within a JARVIS symbols file, containing metadata like name, signature, and call targets. |
| `GraphNode` | Interface | Defines the structure of a single node within the graph, including positional data, metadata, and associated symbols. |
| `GraphLink` | Interface | Defines the structure of a connection between two entities (nodes or paths), including relation type. |
| `GraphData` | Interface | Aggregates the entire graph structure, containing arrays for nodes and links. |
| `ClusterGroup` | Type | An intersection type representing a group of nodes, adding grouping metadata like level and parent key. |
| `GraphConfig` | Interface | Holds all configuration parameters for the graph visualization, including settings for DAG mode, color schemes, physics simulation, and camera controls. |

## 3. Implementation Details & Side Effects
- **Core Logic:** The file primarily serves as a schema definition layer. It defines complex nested structures, such as `GraphConfig`, which encapsulates parameters for physics simulation (e.g., `clusterSpacing`, `chargeRange`) and visual rendering (e.g., `colors.nodes.opacities`).
- **Side Effects:** None.
- **Error Handling:** None.

## 4. Dependencies & Configuration
**Environment & Configuration:**
No environment variables or external configurations required.

**Module Dependencies:**
- **Standard/External:** None.
- **Internal:** [core/graph.model.md](/core/graph.model.md)
