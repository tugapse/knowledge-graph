## 1. Overview & Purpose
| Component | Source File |
| :--- | :--- |
| GraphSearchComponent | [/components/graph-search/graph-search.ts](/components/graph-search/graph-search.ts) |

This component is responsible for providing a dynamic, searchable interface that allows users to query the knowledge graph data. Its primary function is to take a user input string, traverse the graph nodes, and calculate a relevance score for each node based on how well its metadata (name, symbols, summary, etc.) matches the query. It presents these matches in a ranked list, enabling quick navigation to relevant parts of the documentation.

Architecturally, `GraphSearchComponent` acts as a presentation layer controller. It consumes graph data and state management from [GraphStateService](/services/graph-state.service.md) and utilizes [GraphHierarchyService](/services/graph-hierarchy.service.md) to determine visual properties like node coloring. It relies on core data structures defined in [GraphNode](/core/graph.model.md) and utility functions from [docSectionsOf](/core/doc-sections.md) to perform its scoring logic.

## 2. Public API & Interfaces
| Entity | Type | Description |
| :--- | :--- | :--- |
| `SearchResult` | Interface | Defines the structure for a single search result, including the matched node, relevance score, and highlighting details. |
| `highlight` | Function | Splits input text into parts, marking occurrences of a query string `q` as 'hit'. |
| `highlightWords` | Function | Similar to `highlight`, but marks individual words within the query `q` separately in the text. |
| `GraphSearchComponent` | Class | Manages the search UI, handles input events, and orchestrates the search process against the graph data. |

## 3. Implementation Details & Side Effects
- **Core Logic:** The component maintains a list of all graph nodes and executes a scoring function (`score`) for each node against the current query. The scoring logic prioritizes exact matches, then prefix matches, followed by matches within symbols, and finally falls back to matching against structured metadata fields (question, type, summary, docs). Results are sorted by score descendingly and limited to 30.
- **Side Effects:** Interacts with the DOM via `@ViewChild` elements for input focus and scrolling. It subscribes to state changes from [GraphStateService](/services/graph-state.service.md) to update its internal node list and closes the search panel when a node or cluster is selected.
- **Error Handling:** The `runSearch` method handles an empty query by clearing results and closing the panel. The scoring function returns `null` if no relevant match can be found for a node based on the query.

## 4. Dependencies & Configuration
**Environment & Configuration:**
- None

**Module Dependencies:**
- **Standard/External:** `rxjs`
- **Internal:** [GraphStateService](/services/graph-state.service.md), [GraphHierarchyService](/services/graph-hierarchy.service.md), [GraphNode](/core/graph.model.md), [docSectionsOf](/core/doc-sections.md)
