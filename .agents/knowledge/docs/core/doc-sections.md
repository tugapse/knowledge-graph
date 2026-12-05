## 1. Overview & Purpose
| Component | Source File |
| :--- | :--- |
| DocSections | [core/doc-sections.ts](/core/doc-sections.ts) |

This component is responsible for parsing structured documentation embedded within Markdown content associated with a `GraphNode`. It transforms raw Markdown text into a highly structured object (`DocSections`) that defines the metadata, lead paragraph, and specific sections (like "How it works" or "Configuration") of the documentation.

It serves as a critical utility layer within the application's documentation pipeline. It consumes raw Markdown, extracts semantic meaning based on predefined heading patterns, and structures this data for consumption by other parts of the application, such as the documentation renderer or navigation system, which might reference components like [GraphNode](/core/graph.model.md).

## 2. Public API & Interfaces
| Entity | Type | Description |
| :--- | :--- | :--- |
| `DocLink` | Interface | Defines a link structure containing a display label and a target URL. |
| `DocListItem` | Interface | Represents a list item, containing its text content and an array of associated `DocLink`s. |
| `DocSection` | Interface | Defines a single section within the documentation, including its heading, a generated slug, and body content. |
| `DocSections` | Interface | The primary structure holding all parsed documentation metadata, including title, source path, and categorized sections. |
| `slugify` | Function | Converts a string into a URL-friendly slug format, prefixed with "doc-". |
| `listItems` | Function | Parses a block of text, extracting lines that start with markdown list markers (`-` or `*`) into an array of trimmed strings. |
| `docLinks` | Function | Scans a Markdown string for patterns matching `[label](href)` and returns an array of `DocLink` objects. |
| `isNoneNote` | Function | Checks if the provided body string matches the pattern indicating "no configuration." |
| `parseDocSections` | Function | Takes a raw Markdown string and returns a fully populated `DocSections` object by parsing headings and content blocks. |
| `docSectionsOf` | Function | Retrieves the parsed `DocSections` for a given `GraphNode`, utilizing a `WeakMap` cache to prevent redundant parsing if the node's markdown content has not changed. |

## 3. Implementation Details & Side Effects
- **Core Logic:** The `parseDocSections` function iterates line-by-line through the input Markdown. It uses regex to identify H1 (for title/sourcePath) and H2 headings (which trigger the start of a new section). Content lines are accumulated until the next heading is found, at which point the current section is flushed and processed based on its heading prefix (e.g., "look here" populates `lookHere`). The `docSectionsOf` function manages caching based on the node's `raw_markdown` property.
- **Side Effects:** None. The component is purely computational, performing string manipulation and object construction based on input data.
- **Error Handling:** The `parseDocSections` function handles null or empty input Markdown by returning a default, empty `DocSections` object.

## 4. Dependencies & Configuration
**Environment & Configuration:**
- No environment variables or external configurations required.

**Module Dependencies:**
- **Standard/External:** None.
- **Internal:** [core/graph.model.ts](/core/graph.model.ts)
