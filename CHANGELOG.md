# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [2.2.0] - 2026-12-29

### Added

- **Omega Engine 3D renderer**: replaced `3d-force-graph` / Three.js with `omega-game-engine` (`^9.13.0`),
  using WebGL2 instanced rendering for nodes, links, directional particles, glow halos, and a deep-space
  starfield, paired with `d3-force-3d` for physics and DAG layouts.
- **Native Engine Quality UI**: added a floating `QUALITY // FPS` pill and `ENGINE QUALITY` panel
  rendered with `omega-game-engine`'s native `UiCanvas`, exposing `low` / `medium` / `high` / `ultra`
  presets, anti-aliasing (`OFF` / `FXAA` / `MSAA 4X`), tone mapping (`NONE` / `REINHARD` / `ACES`),
  bloom glow, depth fog, starfield toggle, render scale, dynamic resolution, and live FPS / draw /
  triangle stats. Quality settings are persisted with the style config.
- **Hierarchical 3D cluster packing**: bottom-up widescreen Fibonacci-sphere packing with
  affinity-guided relaxation and sphere separation prevents cluster blobs and scales spacing
  automatically with cluster size and depth (computed on load and when layout settings change).
- **2D label decluttering**: overlapping cluster badges and node pills are gently nudged apart in
  screen space so labels stay readable and clickable without popping in and out while orbiting.

### Changed

- **Link and particle focus rules**: idle connections are kept very subtle; active links and
  directional particles light up when selecting a node or a compact cluster (up to 2 direct child
  sub-clusters), avoiding hairballs on large parent clusters.
- **Hierarchical cluster node opacity**: when a cluster is selected, its direct nodes stay fully
  opaque, nested child clusters halve opacity per level (`0.5^depth`), sibling clusters drop to
  `0.25`, and unrelated clusters use the background faded opacity.
- **Navigation and framing**: sharper camera controls, widescreen cluster proportions, auto-framing
  around the inspector panel, and hover elevation for HUD labels.

### Fixed

- Filtered orphan links referencing missing nodes before starting `d3-force-3d`, preventing layout
  aborts and frozen physics controls on datasets with stale links.
- Removed `forceCenter()` tug-of-war in cluster mode so heavily skewed graphs stay balanced.
- Kept mouse-wheel zoom and right/middle-drag pan working at all times, even when hovering HTML
  labels or after clicking badges/inspector panels blurs the WebGL canvas.
- Prevented node labels from disappearing and reappearing while rotating the camera by replacing
  hard overlap culling with bounded 2D soft decluttering.

## [2.1.1] - 2026-12-05

### Fixed

- Running from a project root or from `.agents` read every JSON file (docs, symbols, `package-lock.json`)
  as knowledge and turned their absolute paths into clusters (`HOME / FABIO / ...`), with no docs or
  symbols attached. `-k` now finds the JARVIS output from the project (`.agents/knowledge`), the output
  folder, its parent or its `knowledge/` folder, so `run.sh` works from the project root.
- JSON files without `component` are skipped, and a missing `source_path` falls back to the path inside
  `knowledge/`, never the absolute one.
- `-d` / `-s` accept the JARVIS output folder and use its `docs/` / `symbols/`; `-r` ignores a leading `./`.
- Clear messages instead of silent results: no JARVIS output found, `-k` pointing at a file, an invalid
  `-p`, and flags that do nothing in the chosen mode (`--force`, `--skip-client-build`,
  `--rebuild-client`, `-b` with `--export`).

## [2.1.0] - 2026-12-05

### Changed

- CLI: `-d` / `-s` default to the `docs/` and `symbols/` folders JARVIS writes next to `knowledge/`
  when they exist, and to none otherwise. The CLI prints which folders it uses and warns when an
  explicit `-d` / `-s` folder does not exist.

### Docs

- Refreshed this repo's own knowledge (`.agents/knowledge`) and the live demo data (`docs/data.json`).

## [2.0.1] - 2026-12-05

### Added

- VS Code workspace colour settings (`.vscode/settings.json`).

## [2.0.0] - 2026-12-05

### Changed

- **New JARVIS knowledge format** (breaking): the viewer now reads the folder JARVIS writes per
  project, with `knowledge/`, `symbols/` and `docs/` side by side. `-k` points at that folder (or at
  its `knowledge/`), `-d` and the new `-s/--symbols` override where the docs and symbols come from.
  The old format (`graph_nodes`, `## 1. Overview & Purpose`, `**Internal:**`) is no longer read.
- **Inspector**: the SPECS tab is now OVERVIEW and shows the doc's purpose, "Look here to"
  questions, contracts & pitfalls, configuration, "Not here", a side-effects flag and the symbol count.
- **Smaller text**: the whole UI uses a type scale based on a 12px normal text size.
- **Search** matches symbol names, "Look here to" questions, docs and symbol descriptions; prose
  fields match word by word. Keywords are gone (the new format has none).
- Doc-inferred links are now `see` links from the docs' "Not here" section (they were `uses` links
  from "**Internal:**").
- A top folder shared by every file (e.g. `ai/`) no longer becomes a cluster of its own.
- Idle links (nothing selected) are dimmer, 0.2 instead of 0.5, so dense graphs don't turn into a
  hairball; the selection's links still light up fully.
- Layout defaults: nodes inside a cluster about 50% further apart, bigger clusters spread more
  (spacing grows with √nodes), and clusters sit closer together: smaller orbits that grow with the
  cluster's size, shorter links between clusters, and a repulsion that only reaches nearby nodes
  (new `physics.chargeRange`, 300; `0` = no limit) so it no longer pushes whole clusters apart.
  Clusters are framed from slightly further away.
- The style panel now saves only what differs from the defaults, so later default or config file
  changes still reach settings you never touched.
- Component names no longer show a file extension when the knowledge includes one.
- This repo's own knowledge, regenerated in the new format, lives in `.agents/knowledge/` (it was
  `_knowledge/` + `_docs/`): `./run.sh -k .agents/knowledge` shows the viewer's own code. The live
  demo (`docs/`) and the dev sample data (`public/data.json`) are built from it.

### Added

- **SYMBOLS tab** in the inspector: every symbol as a filterable tree (by kind and text) with
  signature, parameters, returns, raises, side effects, calls and docstring notes. Calls to other
  files and to symbols in the same file are links; search results for a symbol open it here.
- **`calls` links** between files, from the symbols' resolved calls.
- **Inspector text zoom**: `A−` / `A+` (and `Ctrl −` / `Ctrl +` / `Ctrl 0`) in the inspector header,
  remembered in the browser.
- **Text size** slider in the style panel (*Interface*), which scales every panel.
- DOCS tab section bar to jump between the doc's sections.
- Cluster view: symbol, side-effect and documented-file totals.
- Graph tooltip: symbol count and side-effects marker.
- **Project config file**: every visual and layout setting (colors, sizes, opacities, particles,
  labels, text size, tree layout, physics) can come from a JSON file used as the defaults.
  `--init-config [FILE]` writes one with every setting, its default and a note per section
  (`./graph-config.json` by default; `--force` overwrites). The viewer picks up `graph-config.json`
  from the current folder or the `-k` folder by itself; `-c FILE` points at another one. Re-read on
  every page load and copied into static bundles as `config.json`. `graph-config.example.json` is the
  full file for reference.
- The built-in style defaults now live in `src/core/default-style.json`, shared by the client and the CLI.
- **`--export DIR`**: writes only `data.json` and `config.json` into a folder that already holds a
  built viewer (e.g. a copy of `docs/`), so a project's data can be refreshed without npm.
- **`GUIDE.md`**: how to run it, build a static site, use only the viewer, configure every setting,
  the input format, development and troubleshooting. The README now points there for the details.
- **Node spacing in clusters** (`physics.clusterSpacing`): nodes of a cluster keep at least
  `base + √nodes × perSqrtNode` apart, so bigger clusters spread out more. Also in the style panel.

### Fixed

- Faster first layout: nodes start near their cluster instead of all at the origin, so there is no
  big initial explosion, and the simulation cools down in about half the time.
- Focusing a cluster (or a node, or a search) with more nodes than `labels.maxPills` no longer hides
  every label: up to `maxPills` are shown, the cluster's own nodes first, then its sub-clusters level
  by level, the most connected first; nodes off screen don't take a slot.
- Clicking a cluster badge now frames the cluster in the free space left of the inspector, like
  selecting a node does, instead of the screen centre (where the panel covered it).

## [1.2.0] - 2026-11-27

### Added

- **Knowledge viewer**: a prebuilt, standalone build of the graph viewer in
  `knowledge_viewer/`, loaded with the project's own knowledge graph (`data.json`).
- **Project knowledge**: per-file knowledge entries in `_knowledge/`.
- **Docs**: Markdown documentation for every app, component, core and service
  file in `_docs/`.

### Changed

- Style panel: "Max node labels" now sits at the top of the Labels section, and
  the node label size slider goes up to 16 (was 22).
- Angular CLI analytics turned off.

## [1.1.0] - 2026-11-27

### Added

- **Smooth selection fades**: selecting or deselecting a node now fades the rest
  of the graph in and out instead of switching instantly.
- **Camera avoids the inspector**: when you focus a node, the camera offsets so
  the node isn't hidden behind the inspector panel.
- **New README**: why the project exists, what it does, getting started, a quick
  tour, the input format and screenshots.

## [1.0.0] - 2026-11-11

First release of the Angular/TypeScript app.

### Added

- Angular app with standalone components for the 3D knowledge graph viewer.
- Redesigned HUD, search with results list, and a richer node inspector with
  navigation history.
- Style panel for tuning the graph's look.
- Graph normalization and subsystem clustering.

### Changed

- The Python runner now drives the Angular production build.

[Unreleased]: https://github.com/tugapse/knowledge-graph/compare/v2.1.1...HEAD
[2.1.1]: https://github.com/tugapse/knowledge-graph/compare/v2.1.0...v2.1.1
[2.1.0]: https://github.com/tugapse/knowledge-graph/compare/v2.0.1...v2.1.0
[2.0.1]: https://github.com/tugapse/knowledge-graph/compare/v2.0.0...v2.0.1
[2.0.0]: https://github.com/tugapse/knowledge-graph/compare/v1.2.0...v2.0.0
[1.2.0]: https://github.com/tugapse/knowledge-graph/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/tugapse/knowledge-graph/compare/589183b...v1.1.0
[1.0.0]: https://github.com/tugapse/knowledge-graph/tree/589183b
